import { ROOM_NAMES } from '@hendingar/core/venue-aliases';
import { venues } from '@hendingar/core/schema';
import { sql } from 'drizzle-orm';

/**
 * `venueLabel` from core, in SQL, for every select that shows a venue to a reader.
 *
 * "Storsalen" alone does not say which culture house: both Stord and Bømlo have one, and both run
 * films in it. A room name gets its municipality beside it — "Storsalen – Bømlo". Display only:
 * filters and suggestions still match on `venues.name`, which is what the sources write.
 */
export const venueLabelSql = sql<string | null>`case
	when ${venues.municipality} is not null
		and lower(trim(${venues.name})) in (${sql.join(
			ROOM_NAMES.map((name) => sql`${name}`),
			sql`, `
		)})
	then ${venues.name} || ' – ' || ${venues.municipality}
	else ${venues.name}
end`;
