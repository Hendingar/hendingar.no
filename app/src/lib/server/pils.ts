import { and, inArray, ne, or, sql } from 'drizzle-orm';
import { events, sources, venues } from '@hendingar/core/schema';
import { permits } from './beer-permits.ts';

// Evaluate each occurrence in Norwegian local time, before limiting the results.
// Match whole venue names within one municipality. Unknown places fail closed.
export function beerPermitFilter() {
	if (!permits.length) return null;
	const local = sql`(${events.startsAt} at time zone 'Europe/Oslo')`;
	const name = sql<string>`lower(trim(${venues.name}))`;
	return and(
		ne(events.category, 'kino'),
		sql`coalesce(${sources.slug}, '') not in ('bomlo-kino', 'stord-kino')`,
		sql`${local}::time >= time '18:00'`,
		or(...permits.map((p) => and(
			sql`lower(trim(${venues.municipality})) = ${p.municipality}`,
			inArray(name, p.names),
			sql`${local}::date between ${p.start}::date and ${p.end}::date`
		)))
	);
}
