/**
 * Seeds a local database with enough data to develop against.
 *   pnpm db:up && pnpm db:migrate && pnpm db:seed
 *
 * Idempotent: safe to run repeatedly. Dates are relative to now, because hardcoded 2026 dates
 * silently produce an empty homepage once they pass — `listEvents` only returns the future.
 */
import { eq, sql } from 'drizzle-orm';
import { createDb } from '../src/db.ts';
import { events, ingestRuns, organizers, sources, venues } from '../src/schema.ts';
import { normaliseCategories, type CategorySlug } from '../src/taxonomy.ts';

const url = process.env.DATABASE_URL;
if (!url) {
	console.error('DATABASE_URL is not set. Run `pnpm db:up` (it creates .env from .env.example).');
	process.exit(1);
}

const db = createDb(url);

function daysFromNow(days: number, hour: number, minutes = 0): Date {
	const d = new Date();
	d.setDate(d.getDate() + days);
	d.setHours(hour, minutes, 0, 0);
	return d;
}

const [source] = await db
	.insert(sources)
	.values({
		slug: 'detskjer-sunnhordland',
		name: 'Det skjer Sunnhordland',
		url: 'https://detskjer.sunnhordland.no/events',
		region: 'Sunnhordland',
		attribution: 'Det skjer Sunnhordland',
		// Registered here too, so /datasamling has a coherent source to describe on a machine that
		// has only ever run the seed — a developer's laptop, or CI.
		kind: 'json-api',
		endpoint: 'https://detskjer.sunnhordland.no/api/events',
		// Their own favicon, read from the <link rel="icon"> on their site.
		iconUrl:
			'https://superlocal-production.s3.eu-west-1.amazonaws.com/uploads/clients/header_style/1e6e4e2e-20e7-4390-a4cd-279f89e8b678/favicon/favicon-196.png',
		scheduleCron: '0 5 * * *',
		trusted: true,
		lastRunAt: new Date()
	})
	.onConflictDoUpdate({
		target: sources.slug,
		set: {
			name: 'Det skjer Sunnhordland',
			kind: 'json-api',
			endpoint: 'https://detskjer.sunnhordland.no/api/events',
			iconUrl:
				'https://superlocal-production.s3.eu-west-1.amazonaws.com/uploads/clients/header_style/1e6e4e2e-20e7-4390-a4cd-279f89e8b678/favicon/favicon-196.png',
			scheduleCron: '0 5 * * *',
			trusted: true
		}
	})
	.returning();

const [venue] = await db
	.insert(venues)
	.values({
		name: 'Den Blå Time',
		slug: 'den-bla-time',
		municipality: 'Stord',
		/*
		 * A street and a postnummer, because `location.address` is what Google's Event rich result
		 * requires and a seed without one cannot show whether we emit it. The same reason the seed
		 * carries posters and several days: a feature that is not observable in the seed is a
		 * feature the end-to-end suite cannot assert.
		 *
		 * Deliberately only on this venue. Kulttuuritalo below has none, so the "no address, and
		 * therefore no empty PostalAddress" branch is exercised too.
		 */
		address: 'Borggata 2',
		postalCode: '5417',
		latitude: 59.7789,
		longitude: 5.4986,
		timezone: 'Europe/Oslo',
		geocodeStatus: 'resolved',
		geocodedAt: new Date()
	})
	.onConflictDoUpdate({
		target: venues.slug,
		set: { municipality: 'Stord', address: 'Borggata 2', postalCode: '5417' }
	})
	.returning();

// A second venue outside CET, so the timezone handling is exercised by the seed rather than
// only in a test. Formatting in a hardcoded Oslo would show this an hour early.
const [helsinki] = await db
	.insert(venues)
	.values({
		name: 'Kulttuuritalo',
		slug: 'kulttuuritalo',
		municipality: 'Helsinki',
		latitude: 60.1908,
		longitude: 24.9412,
		timezone: 'Europe/Helsinki',
		geocodeStatus: 'resolved',
		geocodedAt: new Date()
	})
	.onConflictDoUpdate({ target: venues.slug, set: { municipality: 'Helsinki' } })
	.returning();

if (!source || !venue || !helsinki) throw new Error('seed failed: insert returned no row');

await db
	.insert(events)
	.values([
		{
			sourceId: source.id,
			externalId: 'seed-1',
			title: 'Konsert på Den Blå Time',
			category: 'musikk',
			startsAt: daysFromNow(3, 20),
			endsAt: daysFromNow(3, 23, 30),
			venueId: venue.id,
			status: 'published'
		},
		{
			sourceId: source.id,
			externalId: 'seed-2',
			title: 'Teater: Ein draum om hausten',
			category: 'teater',
			startsAt: daysFromNow(11, 19),
			endsAt: daysFromNow(11, 21),
			venueId: venue.id,
			status: 'published'
		},
		{
			sourceId: source.id,
			externalId: 'seed-3',
			title: 'Kvöldkonsertti Helsingissä',
			category: 'musikk',
			startsAt: daysFromNow(6, 20),
			endsAt: daysFromNow(6, 22),
			venueId: helsinki.id,
			status: 'published'
		},
		{
			// Started already, still running — must remain visible. Regression guard for the bug
			// where `gte(startsAt, now)` hid events for their whole duration.
			sourceId: source.id,
			externalId: 'seed-4',
			title: 'Utstilling: Havet og oss',
			category: 'utstilling',
			startsAt: daysFromNow(-2, 10),
			endsAt: daysFromNow(9, 18),
			venueId: venue.id,
			status: 'published'
		},
		{
			/*
			 * A place that is open, not an event that happens — `kind` resolves to `standing`.
			 *
			 * Modelled on the row that forced ADR 0013: an escape room the museum's calendar
			 * publishes as one event running for years. Without it in the seed, every guard about
			 * standing offers would pass against data that could not fail them, and the listing
			 * filter could come off without anything noticing.
			 *
			 * The dates are relative like everything else here, so the span stays over the
			 * threshold however long this seed sits unused.
			 */
			sourceId: source.id,
			externalId: 'seed-standing',
			title: 'Sunnhordland Escape',
			category: 'anna',
			startsAt: daysFromNow(-400, 0),
			endsAt: daysFromNow(400, 0),
			venueId: venue.id,
			status: 'published'
		}
	])
	.onConflictDoNothing({ target: [events.sourceId, events.externalId] });

/*
 * Twelve more published events, so a seed-only database looks like the product instead of like a
 * near-empty one.
 *
 * This is not padding. `/hendingar` is a day-grouped grid with thumbnails, and neither property is
 * observable at four rows: nothing groups, and no tile has a poster. Two listing specs asserted
 * both against data that only `pnpm ingest` ever produced, so CI — which must not reach the
 * network (rule 6) and therefore never runs the importer — failed on data it could not create.
 * Fixing the seed keeps the assertions honest; lowering them would have hidden the real gap.
 *
 * Posters point at a local same-origin file rather than the source's CDN, for the same reason.
 */
const POSTER = '/seed-poster.svg';

const filler = (
	externalId: string,
	title: string,
	category: CategorySlug,
	day: number,
	hour: number,
	venueId: number,
	poster = false,
	extraCategories: readonly CategorySlug[] = []
) => {
	const categories = normaliseCategories(category, extraCategories);
	return {
		sourceId: source.id,
		externalId,
		title,
		category: categories[0]!,
		categories,
		startsAt: daysFromNow(day, hour),
		endsAt: daysFromNow(day, hour + 2),
		venueId,
		status: 'published' as const,
		posterUrl: poster ? POSTER : null
	};
};

const fillerEvents = [
	filler('seed-5', 'Songkveld i Stord kyrkje', 'kyrkjeliv', 1, 19, venue.id, true, ['musikk']),
	filler('seed-6', 'Fjordcup: finaledag', 'sport', 1, 12, venue.id),
	filler('seed-7', 'Bokbad med Åsta Nordmark', 'litteratur', 2, 18, venue.id, true),
	filler('seed-8', 'Folkedans på kaien', 'dans', 2, 20, venue.id),
	filler('seed-9', 'Stand-up: Ope mikrofon', 'stand-up', 4, 21, venue.id, true),
	filler('seed-10', 'Bondens marknad', 'marknad', 5, 10, venue.id),
	filler('seed-11', 'Smakskveld: lokal sider', 'mat-og-drikke', 7, 19, venue.id, true),
	filler('seed-12', 'Kurs i trykkjekunst', 'kurs', 8, 17, venue.id),
	filler('seed-13', 'Haustfestivalen opnar', 'festival', 9, 15, venue.id, true),
	filler('seed-14', 'Kammermusikk i Helsingfors', 'musikk', 12, 19, helsinki.id, true),
	filler('seed-15', 'Teater: Kvit natt', 'teater', 14, 19, venue.id),
	filler('seed-16', 'Konferanse om lokaljournalistikk', 'konferanse', 16, 9, venue.id)
];

await db
	.insert(events)
	.values(fillerEvents)
	.onConflictDoNothing({ target: [events.sourceId, events.externalId] });

/*
 * A SECOND collected source, because one is not enough to exercise the source filter.
 *
 * /hendingar can filter by source, and that control only renders when there is more than one
 * source to choose between — so on a one-source database the filter is invisible and every spec
 * covering it fails, or worse, passes locally against ingested data and fails only in CI. The same
 * trap as the listing counts: a seed that is not representative moves the failure to the one place
 * it is expensive to debug.
 *
 * The slug matches the real importer's, deliberately. When `pnpm ingest` runs it upserts this same
 * row rather than creating a duplicate, and `pnpm db:sources` leaves it alone because its kind is
 * no longer `link`.
 */
const [library] = await db
	.insert(sources)
	.values({
		slug: 'bomlobibliotek',
		name: 'Bømlo folkebibliotek',
		url: 'https://www.bomlobibliotek.no/kva-skjer/',
		region: 'Sunnhordland',
		attribution: 'Bømlo folkebibliotek',
		kind: 'html',
		endpoint: 'https://www.bomlobibliotek.no/kva-skjer/',
		iconUrl: 'https://www.bomlobibliotek.no/wp-content/uploads/2022/06/webloft-favicon.png',
		scheduleCron: '0 5 * * *',
		trusted: true,
		lastRunAt: new Date()
	})
	.onConflictDoUpdate({
		target: sources.slug,
		set: { name: 'Bømlo folkebibliotek', kind: 'html', trusted: true }
	})
	.returning();

const [libraryVenue] = await db
	.insert(venues)
	.values({
		name: 'Bømlo folkebibliotek',
		slug: 'boemlo-folkebibliotek',
		municipality: 'Bømlo',
		timezone: 'Europe/Oslo',
		geocodeStatus: 'pending'
	})
	.onConflictDoUpdate({ target: venues.slug, set: { municipality: 'Bømlo' } })
	.returning();

if (!library || !libraryVenue) throw new Error('seed failed: library insert returned no row');

const libraryEvent = (
	externalId: string,
	title: string,
	category: CategorySlug,
	day: number,
	hour: number,
	poster: boolean
) => ({
	sourceId: library.id,
	externalId,
	title,
	category,
	startsAt: daysFromNow(day, hour),
	endsAt: daysFromNow(day, hour + 2),
	venueId: libraryVenue.id,
	status: 'published' as const,
	posterUrl: poster ? POSTER : null,
	// The venue has agreed we may use its images — the same fact the importer records.
	posterRightsVerified: poster
});

const libraryEvents = [
	libraryEvent('lib-1', 'Sjakk i biblioteket', 'anna', 1, 19, true),
	libraryEvent('lib-2', 'Språkkafé', 'anna', 3, 15, false),
	libraryEvent('lib-3', 'Lesestund for barnehageborn', 'litteratur', 5, 12, true),
	libraryEvent('lib-4', 'Bokbad i biblioteket', 'litteratur', 10, 18, false)
];

await db
	.insert(events)
	.values(libraryEvents)
	.onConflictDoNothing({ target: [events.sourceId, events.externalId] });

/*
 * One event with a punishing title and a poster.
 *
 * The 320px overflow specs passed for months while the event page overflowed by 415px on real
 * data, because every seeded event was short and posterless. A layout budget is only a budget if
 * the fixture can actually exceed it — so this row carries the longest title and the compound word
 * with no soft break in it that a real Norwegian listing throws at the page.
 */
await db
	.insert(events)
	.values({
		sourceId: source.id,
		externalId: 'seed-longest',
		title:
			'Viser, historie og humor «Frå Vestlandet til Amerika i 200 år» — ei framsyning om utferd',
		description:
			'Ein framsyning om utvandringshistoria. Meir informasjon på https://detskjer.sunnhordland.no/events/ein-svaert-lang-og-ubrytande-nettadresse-som-ikkje-har-nokon-mjuk-linjeskift-i-seg og hos arrangoerkontoret.',
		category: 'litteratur',
		startsAt: daysFromNow(2, 19),
		endsAt: daysFromNow(2, 21),
		venueId: venue.id,
		status: 'published',
		posterUrl: POSTER,
		posterRightsVerified: true
	})
	.onConflictDoNothing({ target: [events.sourceId, events.externalId] });

/*
 * The same event four times on one day, from ONE source.
 *
 * This is what public swimming looks like: four sessions you attend one of. Consolidation
 * deliberately leaves them alone — they are four real events — so the listing stacks them into one
 * card instead. Without this in the seed, every spec covering that card passes vacuously.
 */
const swimDay = 8;
await db
	.insert(events)
	.values(
		[10, 12, 17, 19].map((hour) => ({
			sourceId: library.id,
			externalId: `seed-swim-${hour}`,
			title: 'Offentleg symjing',
			category: 'sport' as const,
			startsAt: daysFromNow(swimDay, hour),
			endsAt: daysFromNow(swimDay, hour + 1),
			venueId: libraryVenue.id,
			status: 'published' as const,
			posterUrl: POSTER,
			posterRightsVerified: true
		}))
	)
	.onConflictDoNothing({ target: [events.sourceId, events.externalId] });

/*
 * A half-hour event, and five at the same time.
 *
 * Both shapes exist to be drawn badly by the week grid, and both were. A 30-minute block is about
 * 24px tall, which is not enough for a time, a title and a venue: the lines were squashed to 8px
 * and their glyphs sliced through the middle. Five at once is one past the point where a column
 * can be shared, so the grid has to keep what fits and count the rest.
 *
 * Without these the seed cannot fail either of those specs, so they would pass on every laptop and
 * in CI while the page was visibly broken against real data. That is the same trap the four
 * swimming sessions above exist to avoid.
 */
// Today, so it is always in the week the specs open — the current one. A time earlier than now
// is fine: the calendar shows the past, and the block renders either way.
const tightDay = 0;
await db
	.insert(events)
	.values([
		{
			sourceId: library.id,
			externalId: 'seed-tight-short',
			title: 'Bokprat på kvarteret',
			category: 'litteratur' as const,
			startsAt: daysFromNow(tightDay, 18),
			endsAt: daysFromNow(tightDay, 18, 30),
			venueId: libraryVenue.id,
			status: 'published' as const,
			posterUrl: POSTER,
			posterRightsVerified: true
		},
		...[0, 1, 2, 3, 4].map((n) => ({
			sourceId: library.id,
			externalId: `seed-tight-parallel-${n}`,
			title: `Parallellsesjon ${n + 1}`,
			category: 'kurs' as const,
			startsAt: daysFromNow(tightDay, 19),
			endsAt: daysFromNow(tightDay, 21),
			venueId: libraryVenue.id,
			status: 'published' as const,
			posterUrl: POSTER,
			posterRightsVerified: true
		}))
	])
	.onConflictDoNothing({ target: [events.sourceId, events.externalId] });

/*
 * The same event, reported by both sources — because consolidation is invisible until something
 * needs consolidating.
 *
 * Titles differ the way they really do: one carries an age limit the other omits. `pnpm
 * consolidate` should keep one row and point the other at it, and the event's own page should then
 * credit both. Without this pair in the seed, every spec covering that behaviour passes vacuously.
 */
const duplicateStart = daysFromNow(6, 20);

await db
	.insert(events)
	.values([
		{
			sourceId: source.id,
			externalId: 'seed-dup-a',
			title: 'Bård Tufte Johansen — Prøver å være positiv',
			category: 'stand-up',
			// The one seed event the Pils view (/hendingar?pils=ja) must keep: 20:00 and 18 years.
			ageFrom: 18,
			startsAt: duplicateStart,
			endsAt: daysFromNow(6, 22),
			venueId: venue.id,
			status: 'published',
			posterUrl: POSTER,
			posterRightsVerified: true
		},
		{
			sourceId: library.id,
			externalId: 'seed-dup-b',
			title: 'Bård Tufte Johansen — Prøver å være positiv (18 år)',
			category: 'show',
			categories: ['show'],
			startsAt: duplicateStart,
			endsAt: daysFromNow(6, 22),
			venueId: libraryVenue.id,
			status: 'published',
			posterUrl: null,
			posterRightsVerified: false
		}
	])
	.onConflictDoNothing({ target: [events.sourceId, events.externalId] });

/*
 * Three weekly activities from two organisers — what `/alltid-ope` groups as "Faste aktivitetar".
 *
 * Modelled on aktivitetforalle's `activity` rows: a season as the date range, so `kind` resolves to
 * `standing`, and a timetable in `weekly_hours`. Two from one club so the grouping has something
 * to group, one fortnightly so the cadence has something to say, and two with an age range so
 * the "For" filter has something to narrow. Without them the section and
 * every guard about it would pass against a page that could not show it — and, worse, the specs
 * could not tell a training session leaking into the day list from one that never existed.
 */
const seedOrganizers = await db
	.insert(organizers)
	.values([
		{ slug: 'seed-idrettslag', name: 'Seed Idrettslag' },
		{ slug: 'seed-kyrkjelyd', name: 'Seed Kyrkjelyd' }
	])
	.onConflictDoUpdate({ target: organizers.slug, set: { name: sql`excluded.name` } })
	.returning();
const club = seedOrganizers.find((o) => o.slug === 'seed-idrettslag')!;
const parish = seedOrganizers.find((o) => o.slug === 'seed-kyrkjelyd')!;

await db
	.insert(events)
	.values([
		{
			sourceId: library.id,
			externalId: 'seed-weekly-g12',
			title: 'Fotball G12',
			category: 'sport',
			startsAt: daysFromNow(-60, 0),
			endsAt: daysFromNow(200, 23, 59),
			venueId: libraryVenue.id,
			organizerId: club.id,
			ageFrom: 12,
			ageTo: 12,
			weeklyHours: {
				cadence: 'weekly',
				slots: [
					{ weekday: 2, from: '18:00', to: '19:30' },
					{ weekday: 3, from: '18:00', to: '19:30' },
					{ weekday: 6, from: '11:30', to: '13:00' }
				]
			},
			status: 'published'
		},
		{
			sourceId: library.id,
			externalId: 'seed-weekly-turn',
			title: 'Turn 5-6 år',
			category: 'sport',
			startsAt: daysFromNow(-60, 0),
			endsAt: daysFromNow(200, 23, 59),
			venueId: libraryVenue.id,
			organizerId: club.id,
			ageFrom: 5,
			ageTo: 6,
			weeklyHours: { cadence: 'weekly', slots: [{ weekday: 3, from: '16:30', to: '17:45' }] },
			status: 'published'
		},
		{
			sourceId: library.id,
			externalId: 'seed-weekly-service',
			title: 'Gudsteneste',
			category: 'kyrkjeliv',
			startsAt: daysFromNow(-60, 0),
			endsAt: daysFromNow(200, 23, 59),
			venueId: libraryVenue.id,
			organizerId: parish.id,
			weeklyHours: { cadence: 'even-weeks', slots: [{ weekday: 7, from: '11:00', to: '12:30' }] },
			status: 'published'
		}
	])
	.onConflictDoNothing({ target: [events.sourceId, events.externalId] });

/*
 * Three human submissions, so /datasamling's submission log is not empty on a machine that has
 * only ever run the seed — the same reason the source metadata is registered here.
 *
 * One of each outcome, because all three render differently and a seed missing one hides a whole
 * behaviour: the rejected row has its title withheld, the pending row is a title with nowhere to
 * go, and the published row is the only one that is a LINK — to its own page, and to the
 * `/hendingar?kjelde=innsendt` listing the section points at. With only the first two, the log
 * looked correct while the thing it exists to celebrate — a submission that went out — could not
 * be seen at all.
 *
 * `sourceId` stays null on every one: that is what makes an event a submission rather than an
 * import.
 */
const submissionSeeds = [
	{
		title: 'Bygdekino: Kunsten å vere lykkeleg',
		category: 'anna' as const,
		startsAt: daysFromNow(6, 19),
		endsAt: daysFromNow(6, 21),
		venueId: venue.id,
		status: 'published' as const,
		submissionOutcome: 'approved' as const,
		submissionMethod: 'photo' as const,
		/*
		 * A kept photograph, in both of the shapes one is stored in: the card's 16:10 crop, and
		 * the whole picture the event page shows instead. Without the second, nothing in the seed
		 * could tell an event page drawing the crop from one drawing the poster.
		 */
		posterUrl: POSTER,
		posterWholeUrl: '/seed-poster-heile.svg',
		verificationNotes:
			'Alle avgjerande sjekkar gjekk gjennom. Ingen kjelde-URL oppgitt, så vi kunne ikkje stadfeste hendinga andre stader. Det åleine stoppar henne ikkje.'
	},
	{
		title: 'Quiz på Kaikanten',
		category: 'anna' as const,
		startsAt: daysFromNow(4, 19),
		endsAt: daysFromNow(4, 21),
		venueId: venue.id,
		status: 'pending' as const,
		submissionMethod: 'photo' as const,
		verificationNotes:
			'Lese frå ein plakat. Kontrollen fann ikkje hendinga hos ei kjelde, så ho ventar på ein person.'
	},
	{
		title: 'KJØP BILLIGE KLOKKER NO!!!',
		category: 'anna' as const,
		startsAt: daysFromNow(2, 12),
		endsAt: null,
		venueId: null,
		status: 'rejected' as const,
		submissionMethod: 'form' as const,
		verificationNotes: 'Vurdert som reklame, ikkje ei hending. Lagra, ikkje sletta.'
	}
];

const [existingSubmission] = await db
	.select({ id: events.id })
	.from(events)
	.where(sql`${events.sourceId} is null`)
	.limit(1);
if (!existingSubmission) await db.insert(events).values(submissionSeeds);

/*
 * A little run history, so the status board has something to render locally and in CI.
 *
 * `trigger: 'seed'` rather than 'schedule' — these did not happen, and the board must never let
 * fabricated history pass for the real thing.
 */
const seedRuns = [2, 1, 0].map((daysAgo) => ({
	sourceId: source.id,
	startedAt: daysFromNow(-daysAgo, 5),
	finishedAt: daysFromNow(-daysAgo, 5, 1),
	status: 'success' as const,
	trigger: 'seed',
	fetched: 126,
	created: daysAgo === 2 ? 105 : 0,
	updated: 0,
	unchanged: daysAgo === 2 ? 0 : 105,
	rejected: 0,
	durationMs: 3000 + daysAgo * 120,
	message: null
}));

/*
 * The second source needs runs too. A collected source with no run history is a state
 * /datasamling is built to make visible — "Ikkje køyrt" — so seeding one without runs quietly
 * puts the board in its warning state and hides the strip the page exists to show.
 */
const librarySeedRuns = [1, 0].map((daysAgo) => ({
	sourceId: library.id,
	startedAt: daysFromNow(-daysAgo, 5),
	finishedAt: daysFromNow(-daysAgo, 5, 1),
	status: 'success' as const,
	trigger: 'seed',
	fetched: 12,
	created: daysAgo === 1 ? 4 : 0,
	updated: 0,
	unchanged: daysAgo === 1 ? 0 : 4,
	rejected: 0,
	durationMs: 2100 + daysAgo * 90,
	message: null
}));

const [existingRun] = await db
	.select({ id: ingestRuns.id })
	.from(ingestRuns)
	.where(eq(ingestRuns.sourceId, source.id))
	.limit(1);
if (!existingRun) await db.insert(ingestRuns).values([...seedRuns, ...librarySeedRuns]);

const [{ count } = { count: 0 }] = await db
	.select({ count: events.id })
	.from(events)
	.where(eq(events.status, 'published'))
	.limit(1);

console.log(
	`seeded: 2 sources, 3 venues, ${4 + fillerEvents.length + libraryEvents.length + 7} events, ${submissionSeeds.length} submissions, ${existingRun ? 0 : seedRuns.length + librarySeedRuns.length} runs (sample id ${count})`
);
process.exit(0);
