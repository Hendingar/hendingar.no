import { and, eq, inArray, ne, or, sql } from 'drizzle-orm';
import { events, sources, venues } from '@hendingar/core/schema';
import { permits } from './beer-permits.ts';
import { adult, noService, service } from './pils-signals.ts';

export function pilsFilter() {
	const local = sql`(${events.startsAt} at time zone 'Europe/Oslo')`;
	const name = sql<string>`lower(trim(${venues.name}))`;
	const municipality = sql<string>`lower(trim(${venues.municipality}))`;
	const program = sql`lower(regexp_replace(concat_ws(' ', ${events.title}, ${events.description}), '[[:space:]]+', ' ', 'g'))`;

	// The three culture houses and their rooms are not in the permit list.
	// Like any other venue they can qualify on the individual event alone.
	const licensed = permits.map((p) =>
		and(
			sql`${municipality} = ${p.municipality}`,
			inArray(name, p.names),
			sql`${local}::date between ${p.start}::date and ${p.end}::date`
		)
	);

	return and(
		ne(events.category, 'kino'),
		sql`not ('kino'::category = any(${events.categories}))`,
		sql`coalesce(${sources.slug}, '') not in ('bomlo-kino', 'stord-kino')`,
		sql`${local}::time >= time '18:00'`,
		sql`${program} !~ ${noService}`,
		or(
			eq(events.ageFrom, 18),
			sql`${program} ~ ${adult}`,
			sql`${program} ~ ${service}`,
			...licensed
		)
	);
}
