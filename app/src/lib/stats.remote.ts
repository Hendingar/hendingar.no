import { query } from '$app/server';
import { desc, eq, gte, sql } from 'drizzle-orm';
import { eventViewDays, events } from '@hendingar/core/schema';
import type { CategorySlug } from '@hendingar/core/taxonomy';
import { FACETS, type Facet } from '@hendingar/core/traffic';
import { db } from './server/db';

/**
 * Everything /statistikk draws, in one query function.
 *
 * Every number is a sum over counters that never held a person: `traffic_hours` and
 * `traffic_facets` (traffic.ts), `event_view_days` (opens per event per day), hearts by day, and
 * events by the day they arrived. Nothing here can be narrowed to one reader, and nothing is
 * shown that the counters did not record — a week before counting began is absent, not zero.
 *
 * Held for a minute per process. The page is public and cheap to request; the sums are not free,
 * and they do not change meaningfully within a minute.
 */

/** Weeks of history on the growth chart. */
export const GROWTH_WEEKS = 26;
/** The window for "what people look at", "from where" and "do they come back". */
export const RECENT_DAYS = 30;
/** The window for the weekday × hour grid: eight of each weekday. */
export const HEAT_DAYS = 56;

export type WeekRow = {
	/** Monday of the ISO week, `YYYY-MM-DD`. */
	week: string;
	visits: number;
	pageViews: number;
	opens: number;
	hearts: number;
	submitted: number;
	imported: number;
};

export type Statistics = {
	/** The first day each counter has data for. Null until it has any. */
	since: { traffic: string | null; opens: string | null };
	recent: {
		visits: number;
		pageViews: number;
		opens: number;
		hearts: number;
		submitted: number;
	};
	weeks: WeekRow[];
	categories: { category: CategorySlug; opens: number }[];
	places: { place: string | null; opens: number }[];
	/** isodow 1 = Monday … 7 = Sunday, hour 0–23 on the Oslo clock. */
	heat: { dow: number; hour: number; pageViews: number }[];
	facets: Record<Facet, { value: string; visits: number }[]>;
};

const TODAY = sql`(now() at time zone 'Europe/Oslo')::date`;
const OSLO = (column: ReturnType<typeof sql>) => sql`(${column} at time zone 'Europe/Oslo')::date`;

let cached: { at: number; value: Statistics } | null = null;
const CACHE_MS = 60_000;

async function compute(): Promise<Statistics> {
	const database = db();
	const growthFrom = sql`date_trunc('week', ${TODAY} - ${GROWTH_WEEKS * 7 - 7}::int)::date`;
	const recentFrom = sql`${TODAY} - ${RECENT_DAYS - 1}::int`;
	const heatFrom = sql`${TODAY} - ${HEAT_DAYS - 1}::int`;

	const [weeks, since, categories, places, heat, facets] = await Promise.all([
		database.execute<{
			week: string;
			visits: number;
			page_views: number;
			opens: number;
			hearts: number;
			submitted: number;
			imported: number;
		}>(sql`
			with weeks as (
				select generate_series(${growthFrom}, date_trunc('week', ${TODAY})::date, interval '1 week')::date as week
			),
			traffic as (
				select date_trunc('week', day)::date as week, sum(visits)::int as visits, sum(page_views)::int as page_views
				from traffic_hours where day >= ${growthFrom} group by 1
			),
			opens as (
				select date_trunc('week', day)::date as week, sum(views)::int as opens
				from event_view_days where day >= ${growthFrom} group by 1
			),
			hearts as (
				select date_trunc('week', ${OSLO(sql`created_at`)})::date as week, count(*)::int as hearts
				from event_hearts where ${OSLO(sql`created_at`)} >= ${growthFrom} group by 1
			),
			arrived as (
				select date_trunc('week', ${OSLO(sql`created_at`)})::date as week,
					count(*) filter (where submission_method <> 'import' and status = 'published')::int as submitted,
					count(*) filter (where submission_method = 'import')::int as imported
				from events where ${OSLO(sql`created_at`)} >= ${growthFrom} group by 1
			)
			select to_char(w.week, 'YYYY-MM-DD') as week,
				coalesce(t.visits, 0) as visits, coalesce(t.page_views, 0) as page_views,
				coalesce(o.opens, 0) as opens, coalesce(h.hearts, 0) as hearts,
				coalesce(a.submitted, 0) as submitted, coalesce(a.imported, 0) as imported
			from weeks w
			left join traffic t using (week)
			left join opens o using (week)
			left join hearts h using (week)
			left join arrived a using (week)
			order by w.week
		`),
		database.execute<{ traffic: string | null; opens: string | null }>(sql`
			select (select to_char(min(day), 'YYYY-MM-DD') from traffic_hours) as traffic,
				(select to_char(min(day), 'YYYY-MM-DD') from event_view_days) as opens
		`),
		// The ORM's select rather than raw SQL, so `category` arrives typed as a CategorySlug.
		database
			.select({ category: events.category, opens: sql<number>`sum(${eventViewDays.views})::int` })
			.from(eventViewDays)
			.innerJoin(events, eq(events.id, eventViewDays.eventId))
			.where(gte(eventViewDays.day, sql`${recentFrom}`))
			.groupBy(events.category)
			.orderBy(desc(sql`2`)),
		database.execute<{ place: string | null; opens: number }>(sql`
			select vn.municipality as place, sum(v.views)::int as opens
			from event_view_days v
			join events e on e.id = v.event_id
			left join venues vn on vn.id = e.venue_id
			where v.day >= ${recentFrom}
			group by 1 order by 2 desc
		`),
		database.execute<{ dow: number; hour: number; page_views: number }>(sql`
			select extract(isodow from day)::int as dow, hour::int as hour, sum(page_views)::int as page_views
			from traffic_hours where day >= ${heatFrom}
			group by 1, 2
		`),
		database.execute<{ facet: string; value: string; visits: number }>(sql`
			select facet, value, sum(visits)::int as visits
			from traffic_facets where day >= ${recentFrom}
			group by 1, 2 order by 3 desc
		`)
	]);

	const weekRows: WeekRow[] = weeks.map((r) => ({
		week: r.week,
		visits: r.visits,
		pageViews: r.page_views,
		opens: r.opens,
		hearts: r.hearts,
		submitted: r.submitted,
		imported: r.imported
	}));

	const byFacet = Object.fromEntries(
		FACETS.map((f) => [f, [] as { value: string; visits: number }[]])
	);
	for (const row of facets) byFacet[row.facet]?.push({ value: row.value, visits: row.visits });

	// "Recent" is the last 30 days. Traffic and opens come from the same tables as the weeks, but
	// summed by day rather than by week so the window is exactly thirty days.
	const recent = await database.execute<{
		visits: number;
		page_views: number;
		opens: number;
		hearts: number;
		submitted: number;
	}>(sql`
		select
			(select coalesce(sum(visits), 0)::int from traffic_hours where day >= ${recentFrom}) as visits,
			(select coalesce(sum(page_views), 0)::int from traffic_hours where day >= ${recentFrom}) as page_views,
			(select coalesce(sum(views), 0)::int from event_view_days where day >= ${recentFrom}) as opens,
			(select count(*)::int from event_hearts where ${OSLO(sql`created_at`)} >= ${recentFrom}) as hearts,
			(select count(*)::int from events where submission_method <> 'import' and status = 'published'
				and ${OSLO(sql`created_at`)} >= ${recentFrom}) as submitted
	`);
	const r = recent[0];

	return {
		since: { traffic: since[0]?.traffic ?? null, opens: since[0]?.opens ?? null },
		recent: {
			visits: r?.visits ?? 0,
			pageViews: r?.page_views ?? 0,
			opens: r?.opens ?? 0,
			hearts: r?.hearts ?? 0,
			submitted: r?.submitted ?? 0
		},
		weeks: weekRows,
		categories: [...categories],
		places: [...places],
		heat: heat.map((h) => ({ dow: h.dow, hour: h.hour, pageViews: h.page_views })),
		facets: byFacet as Statistics['facets']
	};
}

export const siteStatistics = query(async (): Promise<Statistics> => {
	if (cached && Date.now() - cached.at < CACHE_MS) return cached.value;
	const value = await compute();
	cached = { at: Date.now(), value };
	return value;
});
