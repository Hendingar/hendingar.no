import { command } from '$app/server';
import { z } from 'zod';
import { sql } from 'drizzle-orm';
import { sources, trafficFacets, trafficHours } from '@hendingar/core/schema';
import {
	DEVICES,
	REGIONS,
	RETURN_BUCKETS,
	classifyReferrer,
	type Facet
} from '@hendingar/core/traffic';
import { db } from './server/db';
import { enforce } from './server/limits';

/**
 * The traffic counter behind /statistikk: "one more page view", and sometimes "one new visit".
 *
 * Takes nothing that identifies a browser — no client id, no page, no full referrer — for the same
 * reason `recordView` takes no client id: there is nothing here to identify, and that is the design.
 * The referring HOST arrives only to be sorted into a kind and is dropped before anything is
 * written. Day and hour come from the database's clock on the Oslo calendar, never the browser's.
 *
 * See packages/core/src/traffic.ts for what is counted and why it cannot add up to a person.
 */
const input = z.object({
	visit: z
		.object({
			/** Hostname only. 253 is the longest a DNS name can be. */
			from: z
				.string()
				.max(253)
				.regex(/^[a-z0-9.-]+$/)
				.nullable(),
			return: z.enum(RETURN_BUCKETS),
			region: z.enum(REGIONS),
			device: z.enum(DEVICES)
		})
		.optional()
});

/** Cached for the life of the process: the list of calendars changes when an importer is added. */
let sourceHosts: string[] | null = null;

async function hostsOfSources(): Promise<string[]> {
	if (sourceHosts) return sourceHosts;
	const rows = await db().select({ url: sources.url }).from(sources);
	const hosts = new Set<string>();
	for (const { url } of rows) {
		try {
			hosts.add(new URL(url).hostname.toLowerCase().replace(/^www\./, ''));
		} catch {
			// A source with an unparseable URL simply never matches.
		}
	}
	sourceHosts = [...hosts];
	return sourceHosts;
}

const OSLO_DAY = sql`(now() at time zone 'Europe/Oslo')::date`;
const OSLO_HOUR = sql`extract(hour from now() at time zone 'Europe/Oslo')::smallint`;

export const recordTraffic = command(input, async ({ visit }) => {
	enforce('traffic');
	const database = db();
	const isVisit = visit !== undefined;

	await database
		.insert(trafficHours)
		.values({ day: OSLO_DAY, hour: OSLO_HOUR, pageViews: 1, visits: isVisit ? 1 : 0 })
		.onConflictDoUpdate({
			target: [trafficHours.day, trafficHours.hour],
			set: {
				pageViews: sql`${trafficHours.pageViews} + 1`,
				visits: sql`${trafficHours.visits} + ${isVisit ? 1 : 0}`
			}
		});

	if (!visit) return { ok: true };

	const referrer = classifyReferrer(visit.from, 'hendingar.no', await hostsOfSources());
	const facets: { facet: Facet; value: string }[] = [
		{ facet: 'referrer', value: referrer },
		{ facet: 'return', value: visit.return },
		{ facet: 'region', value: visit.region },
		{ facet: 'device', value: visit.device }
	];
	await database
		.insert(trafficFacets)
		.values(facets.map((f) => ({ day: OSLO_DAY, facet: f.facet, value: f.value, visits: 1 })))
		.onConflictDoUpdate({
			target: [trafficFacets.day, trafficFacets.facet, trafficFacets.value],
			set: { visits: sql`${trafficFacets.visits} + 1` }
		});

	return { ok: true };
});
