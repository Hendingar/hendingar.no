import {
	boolean,
	date,
	doublePrecision,
	index,
	integer,
	jsonb,
	pgEnum,
	pgTable,
	primaryKey,
	serial,
	smallint,
	text,
	timestamp,
	uniqueIndex
} from 'drizzle-orm/pg-core';
import { sql } from 'drizzle-orm';
import { CATEGORY_SLUGS } from './taxonomy.ts';
import { STANDING_SPAN_DAYS, type EventKind } from './standing.ts';
import { RECURRENCE_FREQUENCIES } from './recurrence.ts';
import type { Trail } from './trail.ts';
import type { WeeklyHours } from './weekly-hours.ts';
import { VERIFICATION_CHECKS, VERIFICATION_VERDICTS } from './verification.ts';
import { FACETS } from './traffic.ts';

/** Derived from taxonomy.ts — never write this list out by hand. */
export const categoryEnum = pgEnum('category', CATEGORY_SLUGS);

export const eventStatusEnum = pgEnum('event_status', [
	'pending', // submitted or imported, awaiting verification
	'published',
	'flagged', // verification was uncertain — human queue
	'rejected'
]);

/** How a source is collected. Shown on /datasamling so the method is public, not folklore. */
export const sourceKindEnum = pgEnum('source_kind', [
	'json-api', // an undocumented or public JSON endpoint — the cheapest and most stable
	'feed', // iCal or RSS
	'html', // parsed markup, brittle by nature
	'manual', // human submissions
	/*
	 * Known, published, and NOT collected — we link to it and say so.
	 *
	 * A calendar we cannot import is still information a reader wants, and leaving it off the page
	 * makes /datasamling claim a completeness we do not have. Naming it as a link is honest in both
	 * directions: the reader gets somewhere useful, and the gap stays visible instead of being an
	 * absence nobody can see. These rows have no endpoint, no schedule and no runs.
	 */
	'link'
]);

/**
 * What we decided about a human submission, and why it is not on the site.
 *
 * `status` alone could not say this. It carries `published` or `rejected`, which answers "is it
 * visible" and leaves the reader — who has just been told no — with no idea whether we thought
 * their event was spam, a copy of something we already had, or simply unreadable. Those are three
 * different messages and only one of them is worth apologising for.
 *
 * Null on imported events: an importer decides nothing, it copies.
 */
export const submissionOutcomeEnum = pgEnum('submission_outcome', [
	/** Looks real, checks out, published immediately. */
	'approved',
	/** We already have this event. `duplicate_of_id` names which one. */
	'duplicate',
	/** Reads as spam, an advert, or nonsense. Kept, never shown, never apologised for. */
	'shady',
	/** Real-looking but failed a check we cannot wave through — a date in the past, no venue. */
	'declined',
	/**
	 * The same event as one we have, and the sender said so — so it improved that row instead.
	 *
	 * Not a fifth flavour of no. `duplicate` means we decided this was a copy and kept it out of
	 * the way; this means a person confirmed the match and their submission filled gaps on the
	 * canonical row, which `event_contributions` lists field by field. `duplicate_of_id` names
	 * the row they improved, exactly as it does for a `duplicate`.
	 *
	 * Appended, never inserted: `ALTER TYPE … ADD VALUE` only adds at the end, and the order of a
	 * Postgres enum is the sort order of every column that uses it.
	 */
	'contributed'
]);

export const ingestRunStatusEnum = pgEnum('ingest_run_status', [
	'running',
	'success',
	'partial', // finished, but some records were rejected
	'failed'
]);

/** How an event entered the system. Shown on the event, so provenance is never a guess. */
export const submissionMethodEnum = pgEnum('submission_method', [
	'import', // a deterministic importer
	'form', // a human filled in the form
	'photo', // a human photographed a poster and confirmed the extraction
	'link' // a human pasted a URL and confirmed what we read off the page
]);

/** The verification pipeline's stages — names and labels live in ./verification.ts (rule 1). */
export const verificationCheckEnum = pgEnum('verification_check', VERIFICATION_CHECKS);

/** `uncertain` is the one that matters: it routes to a human rather than guessing. */
export const verificationVerdictEnum = pgEnum('verification_verdict', VERIFICATION_VERDICTS);

export const geocodeStatusEnum = pgEnum('geocode_status', [
	'pending',
	'resolved',
	'ambiguous',
	'failed'
]);

/**
 * Where events come from. Importers upsert on (source_id, external_id) so a re-run updates rather
 * than duplicates — see docs/event-sources.md.
 */
export const sources = pgTable('sources', {
	id: serial('id').primaryKey(),
	slug: text('slug').notNull().unique(),
	name: text('name').notNull(),
	url: text('url').notNull(),
	region: text('region').notNull(),
	/** Attribution shown on every event from this source. */
	attribution: text('attribution').notNull(),
	/** How we collect it. Surfaced publicly — see /datasamling. */
	kind: sourceKindEnum('kind').notNull().default('json-api'),
	/** The exact endpoint we call, so the method is inspectable rather than implied. */
	endpoint: text('endpoint'),
	/**
	 * The source's own icon, hotlinked. Per-source data rather than a URL hardcoded in a component,
	 * because the next source will have a different one and /datasamling should not need a code
	 * change to show it. Null renders initials instead — the same fallback the event thumbnails use.
	 */
	iconUrl: text('icon_url'),
	/** Cron expression the scheduled job runs on. Null means "not scheduled yet". */
	scheduleCron: text('schedule_cron'),
	/**
	 * The upstream is editorially moderated, so its events publish on import rather than queueing.
	 *
	 * This is a deliberate, per-source decision and not a default. Untrusted sources — and every
	 * human submission — land as `pending` for the verification pipeline. Making it a column means
	 * the choice is auditable and visible on /datasamling, instead of being a constant buried in
	 * one importer.
	 */
	trusted: boolean('trusted').notNull().default(false),
	active: boolean('active').notNull().default(true),
	/**
	 * One sentence on the source's standing, shown verbatim on /datasamling.
	 *
	 * Its job is the `link` case: saying a calendar is not collected invites the obvious question,
	 * and "renders only in the browser, so there is nothing to read" answers it. The page already
	 * explains its method for everything else; a silent gap would be the one thing it does not
	 * account for.
	 */
	note: text('note'),
	lastRunAt: timestamp('last_run_at', { withTimezone: true })
});

/**
 * One row per importer execution. This is the evidence behind /datasamling: without it the page
 * could only claim a source is being collected, never show that it actually was, when, or what
 * came back. Also the only way a silently-failing importer becomes visible.
 */
/**
 * One collection: every importer, then expiry, consolidation and the kurator, as one scheduled job.
 *
 * `ingest_runs` says how each source went; this says how the night went. Without it the only
 * place a failed night was visible was a GitHub email, and the only place a night that never
 * happened was visible was nowhere. `/datasamling` reads the latest row and says both in words.
 *
 * Written by `pnpm ingest:job` (packages/core/scripts/ingest-job.ts) and nothing else. A job
 * killed by its timeout keeps `running` forever; `jobHealth` reads a row that has been running
 * longer than any job may as interrupted rather than trusting the status.
 */
export const ingestJobs = pgTable(
	'ingest_jobs',
	{
		id: serial('id').primaryKey(),
		startedAt: timestamp('started_at', { withTimezone: true }).notNull().defaultNow(),
		finishedAt: timestamp('finished_at', { withTimezone: true }),
		/** `partial` means some sources failed and the rest ran; `failed` that a step did. */
		status: ingestRunStatusEnum('status').notNull().default('running'),
		/** 'schedule' | 'manual' — how the job was kicked off. */
		trigger: text('trigger').notNull().default('schedule'),
		/** The commit that ran, so a behaviour change is traceable. */
		revision: text('revision'),
		sourcesRun: integer('sources_run').notNull().default(0),
		sourcesFailed: integer('sources_failed').notNull().default(0),
		durationMs: integer('duration_ms'),
		/** Which steps failed, in words. Null on a clean night. */
		message: text('message')
	},
	(t) => [index('ingest_jobs_started_idx').on(t.startedAt)]
);

export const ingestRuns = pgTable(
	'ingest_runs',
	{
		id: serial('id').primaryKey(),
		sourceId: integer('source_id')
			.notNull()
			.references(() => sources.id),
		/** The collection this run was part of. Null for an importer run by hand, outside a job. */
		jobId: integer('job_id').references(() => ingestJobs.id),
		startedAt: timestamp('started_at', { withTimezone: true }).notNull().defaultNow(),
		finishedAt: timestamp('finished_at', { withTimezone: true }),
		status: ingestRunStatusEnum('status').notNull().default('running'),
		/** 'schedule' | 'manual' — how the run was kicked off. */
		trigger: text('trigger').notNull().default('schedule'),

		/** Counts. `rejected` is the interesting one: it means the source changed shape. */
		fetched: integer('fetched').notNull().default(0),
		created: integer('created').notNull().default(0),
		updated: integer('updated').notNull().default(0),
		unchanged: integer('unchanged').notNull().default(0),
		rejected: integer('rejected').notNull().default(0),

		durationMs: integer('duration_ms'),
		/** Populated on failure or partial success. Shown verbatim on /datasamling. */
		message: text('message'),
		/** The commit that produced this run, so a behaviour change is traceable. */
		revision: text('revision')
	},
	(t) => [index('ingest_runs_source_started_idx').on(t.sourceId, t.startedAt)]
);

/**
 * Venues are geocoded once and cached. Sources give us free-text venue names ("Den Blå Time"), and
 * the same venue recurs across hundreds of events — geocoding per event would be both slow and
 * rude to the geocoding provider.
 *
 * NOTE: latitude/longitude are plain columns for now. The PostGIS `geography(Point, 4326)` upgrade
 * is documented in docs/decisions/0005-postgis-geo.md and blocked on confirming the extension is
 * available on our host (issue #2). Proximity queries use a bounding box until then.
 */
export const venues = pgTable(
	'venues',
	{
		id: serial('id').primaryKey(),
		name: text('name').notNull(),
		slug: text('slug').notNull().unique(),
		address: text('address'),
		/**
		 * Norwegian postnummer, four digits, as text.
		 *
		 * `PostalAddress.postalCode` in the JSON-LD, and text rather than an integer because a
		 * postnummer is an identifier that happens to be digits — `0150` is Oslo and `150` is
		 * nothing.
		 *
		 * Additive and nullable, per ADR 0010: the column arrives before anything reads it, and no
		 * venue is required to have one. Several sources hand us a postnummer beside the street
		 * ("Kjøtteinsvegen 66, 5411 Leirvik"), and until now it was parsed and dropped.
		 */
		postalCode: text('postal_code'),
		municipality: text('municipality'),
		latitude: doublePrecision('latitude'),
		longitude: doublePrecision('longitude'),
		/**
		 * IANA zone, e.g. `Europe/Oslo`. Required, not optional: `starts_at` is a timestamptz and
		 * therefore an *instant*, so the wall-clock time a visitor should see is only recoverable
		 * with a zone. Formatting in the server's or the browser's zone silently shifts concerts —
		 * a 20:00 Helsinki gig renders as 19:00 if you assume Oslo. See CLAUDE.md.
		 */
		timezone: text('timezone').notNull().default('Europe/Oslo'),
		geocodeStatus: geocodeStatusEnum('geocode_status').notNull().default('pending'),
		geocodedAt: timestamp('geocoded_at', { withTimezone: true })
	},
	(t) => [index('venues_lat_lon_idx').on(t.latitude, t.longitude)]
);

export const organizers = pgTable('organizers', {
	id: serial('id').primaryKey(),
	slug: text('slug').notNull().unique(),
	name: text('name').notNull(),
	avatarUrl: text('avatar_url')
});

export const recurrenceFreqEnum = pgEnum('recurrence_freq', RECURRENCE_FREQUENCIES);

/**
 * A repeating event's rule. One row per series; the occurrences are rows in `events`.
 *
 * Occurrences are materialised rather than expanded at query time because every listing is
 * `starts_at >= now()` grouped by day, and expanding on read would mean rewriting all of them and
 * losing the index. See docs/decisions/0009-recurring-events.md and `src/recurrence.ts`.
 *
 * The time fields are a wall clock and a zone, not an instant: "torsdager kl 12" is 12:00 local on
 * both sides of a DST change, which is an hour apart in UTC. Storing an instant here and adding
 * seven days per occurrence is the classic way to get that wrong.
 */
export const eventSeries = pgTable('event_series', {
	id: serial('id').primaryKey(),
	freq: recurrenceFreqEnum('freq').notNull(),
	/** Every N periods. 2 with `weekly` is "annakvar veke". */
	interval: integer('interval').notNull().default(1),
	/** ISO weekdays, 1 = Monday. Empty for `daily`. */
	weekdays: integer('weekdays').array().notNull().default([]),
	/** Monthly only: which occurrence of the weekday, or -1 for the last. */
	nth: integer('nth'),
	/** First local date the series can occur on, and the anchor the interval counts from. */
	anchorDate: date('anchor_date', { mode: 'string' }).notNull(),
	/** Last local date, inclusive. Null means open-ended, capped by the horizon. */
	until: date('until', { mode: 'string' }),
	startTime: text('start_time').notNull(),
	endTime: text('end_time'),
	timezone: text('timezone').notNull().default('Europe/Oslo'),
	/**
	 * How far occurrences have been written. The top-up job reads this rather than counting rows,
	 * so an open-ended series extends without re-expanding what already exists.
	 */
	materialisedThrough: date('materialised_through', { mode: 'string' }),
	createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow()
});

export const events = pgTable(
	'events',
	{
		id: serial('id').primaryKey(),
		sourceId: integer('source_id').references(() => sources.id),
		/** The source's own stable id. Null for events submitted directly by a human. */
		externalId: text('external_id'),
		sourceUrl: text('source_url'),

		title: text('title').notNull(),
		description: text('description'),
		category: categoryEnum('category').notNull(),
		/**
		 * Every category that applies (up to `MAX_EVENT_CATEGORIES`), primary first.
		 *
		 * Kept alongside `category` (ADR 0010): `category` stays the primary slug for single-slot
		 * surfaces and zero-downtime rollout, while listings, `/meg` hiding and consolidation read
		 * the full list. Empty on rows written before this column landed — read through
		 * `eventCategories(row.category, row.categories)`.
		 */
		categories: categoryEnum('categories').array().notNull().default([]),

		/**
		 * timestamptz. Importers MUST preserve the source's offset rather than normalising to UTC —
		 * Norwegian event times carry +01:00/+02:00 and users notice when that shifts.
		 */
		startsAt: timestamp('starts_at', { withTimezone: true }).notNull(),
		endsAt: timestamp('ends_at', { withTimezone: true }),

		venueId: integer('venue_id').references(() => venues.id),
		organizerId: integer('organizer_id').references(() => organizers.id),
		/**
		 * Set when this event is one occurrence of a series. Null for a one-off.
		 *
		 * Every listing query stays untouched: an occurrence is an ordinary event that happens to
		 * have siblings, which is the whole point of materialising rather than expanding on read.
		 */
		seriesId: integer('series_id').references(() => eventSeries.id, { onDelete: 'cascade' }),
		/**
		 * When a standing activity meets — "tysdag og onsdag 18:00–19:30". Null for everything else.
		 *
		 * Not a `seriesId`: a series is materialised into the day list, and these must stay out of
		 * it (ADR 0013). This is a timetable to show, never expanded into dates. Its presence is also
		 * what tells a club's weekly training apart from a museum on `/alltid-ope`. See
		 * src/weekly-hours.ts and docs/decisions/0021-weekly-activities.md.
		 */
		weeklyHours: jsonb('weekly_hours').$type<WeeklyHours>(),
		/**
		 * Who it is for, as the source states it: "8–10", "62–100". Both null means the source says
		 * everyone, or says nothing — which for a filter is the same answer.
		 *
		 * Read with `fitsAgeBand`, which matches on overlap, never containment: a group for 16–100
		 * is open to a sixteen-year-old. Inclusive at both ends, as the sources write it.
		 */
		ageFrom: integer('age_from'),
		ageTo: integer('age_to'),
		/**
		 * How hard a trip is and who it is for, as the source grades it — DNT's
		 * `level` and `targetGroups`. Null for everything that is not a graded trip.
		 *
		 * One jsonb column rather than two, because the two arrive together, are read together,
		 * and come from one source today: a `difficulty` column would be empty on every row but
		 * fifty. Typed by `Trail`, and only ever written through `parseTrail`, so the vocabulary
		 * is core's (rule 1). Additive and nullable, per ADR 0010. See src/trail.ts.
		 */
		trail: jsonb('trail').$type<Trail>(),

		/** Outbound ticket link. We never sell tickets — see README non-goals. */
		ctaUrl: text('cta_url'),
		posterUrl: text('poster_url'),
		/**
		 * The same poster at every size the source will serve it, as an `<img srcset>` list —
		 * `"…/s_x.jpg 300w, …/m_x.jpg 500w, …/l_x.jpg 800w"`. Null when the source offers one size.
		 *
		 * A stored string rather than something the app derives, because the ladder is a fact about
		 * the source's CDN and only the importer knows it: Det skjer names its variants with an
		 * `s_`/`m_`/`l_` prefix, Kulturhus takes imgix query parameters, Fjord Norway takes
		 * Cloudinary path segments, Checkin encodes the width in the filename. Deriving that in
		 * `app/` would put four CDNs' URL grammar behind the one component that renders a tile.
		 *
		 * Rendering it needs a `sizes` too, or the browser assumes `100vw` and picks the largest
		 * candidate every time — see EventThumb, which owns the measured `sizes` for a card.
		 */
		posterSrcset: text('poster_srcset'),
		/**
		 * The whole picture somebody sent in, when `poster_url` is only the card's crop of it.
		 *
		 * Submissions are the one place the two differ. A card wants a 16:10 band chosen by the
		 * model, and that crop is what `poster_url` holds, because every card reads it. But a
		 * photographed poster carries the date, the venue and the line-up in its small print, and
		 * the event page showed the same band — the half of the poster with the details in it was
		 * simply never stored. The event page prefers this column; nothing else reads it.
		 *
		 * Null for every imported row: an importer's `poster_url` is already the source's whole
		 * image. Additive and nullable, per ADR 0010.
		 */
		posterWholeUrl: text('poster_whole_url'),
		/** Do not re-host a poster whose rights are unverified (issue #3). */
		posterRightsVerified: boolean('poster_rights_verified').notNull().default(false),
		/**
		 * The event this one duplicates, when several sources list the same thing.
		 *
		 * A tourism board, a venue's own programme and a newspaper calendar all carry the same
		 * concert, spelled three ways. Listings show only rows where this is null; the event's own
		 * page follows it the other way to name every source that reported it. We are an index, so
		 * "three places say this is on" is information, not noise to throw away.
		 *
		 * A column rather than a link table because it is additive, which the expand/contract rule
		 * requires (ADR 0010) — and because one canonical row with pointers answers both questions
		 * a reader has: show me each event once, and tell me who says so.
		 *
		 * Chosen by `pnpm consolidate`, never by an importer: an importer sees one source and
		 * cannot know what the others said.
		 */
		duplicateOfId: integer('duplicate_of_id'),

		/**
		 * When a run first found this event gone from the source that reported it.
		 *
		 * Null while the source still lists it, which is almost always. Set by an importer whose
		 * fetch covers the WHOLE of what the source publishes — see `markGoneUpstream`, which is
		 * also where the reason that qualification matters is written down.
		 *
		 * ## Why a mark and not a delete
		 *
		 * An event cancelled upstream used to stay here until its date passed, which is the site
		 * telling somebody to turn up to something that is not happening. Deleting the row instead
		 * would answer that with a 404 and no explanation, take its hearts and views with it (both
		 * cascade), and break every link anybody had shared. A mark keeps the page, lets it say
		 * what happened, and drops the row out of every listing.
		 *
		 * ## Why a timestamp and not a boolean
		 *
		 * The page can say *when* we noticed, which is the difference between "this is off" and a
		 * reader wondering whether we are out of date. It is also what makes the flag self-healing
		 * readable: a source that blips for one run and comes back clears this on the next, and the
		 * timestamp is how anyone looking at the data can tell a blip from a cancellation.
		 */
		removedUpstreamAt: timestamp('removed_upstream_at', { withTimezone: true }),

		status: eventStatusEnum('status').notNull().default('pending'),
		/** Why the verification agent reached its conclusion — auditable, not a black box. */
		verificationNotes: text('verification_notes'),
		/** How this event arrived. */
		submissionMethod: submissionMethodEnum('submission_method').notNull().default('import'),
		/**
		 * The decision, for submissions. Null for imports, which decide nothing.
		 *
		 * Kept alongside `status` rather than folded into it: `status` answers "is it visible" and
		 * every listing filters on it, while this answers "what did we conclude" and is what the
		 * person who sent it in actually needs told.
		 */
		submissionOutcome: submissionOutcomeEnum('submission_outcome'),
		/**
		 * Which browser sent this in, so the person who sent it can come back and fix it.
		 *
		 * The same opaque, browser-generated id the hearts use — not an account, nothing about the
		 * person, gone when they clear site data. It exists so `/ko` can show somebody their own
		 * submissions and let them revise one until it passes, without anyone logging in.
		 *
		 * It is also the only thing standing between a submission and a stranger editing it, which
		 * is worth being clear-eyed about: it is a 122-bit random value acting as a bearer token.
		 * Infeasible to guess, useless once storage is cleared, and proportionate to what is at
		 * stake — an unpublished event listing. It is not a credential and must never gate anything
		 * that matters more than this.
		 */
		submitterClientId: text('submitter_client_id'),
		/**
		 * The sender's case for an event the checks declined, in their own words.
		 *
		 * Stored rather than passed through and forgotten: the panel's verdicts are shown alongside
		 * it, and an appeal that succeeded is the record of *why* an event the rules said no to is
		 * on the site. Also the thing to read first if the checks turn out to be wrong in a pattern.
		 */
		appealText: text('appeal_text'),
		/** When the panel sat. Non-null means an appeal has been used — there is only one. */
		appealedAt: timestamp('appealed_at', { withTimezone: true }),
		/** Every juror's vote and reasoning, as JSON, so the decision stays auditable. */
		appealVerdicts: text('appeal_verdicts'),
		/**
		 * When the review agent last looked at this event.
		 *
		 * This is what distinguishes the two very different meanings `pending` used to carry:
		 * `pending` with a null `reviewedAt` is waiting for the agent, and `pending` with one set
		 * has been through the agent and escalated to a person. Expressing it this way rather than
		 * adding an `escalated` status keeps the enum — and every query that filters on it —
		 * unchanged, and records *when* the escalation happened, which a status cannot.
		 */
		reviewedAt: timestamp('reviewed_at', { withTimezone: true }),

		/**
		 * An appointment, or a place that is simply open.
		 *
		 * GENERATED, not written by anyone. Fifteen importers build their own `values` object, and a
		 * column each of them had to remember to set is a column the sixteenth would forget — the
		 * row would default to `dated` and land back in the middle of the day list, which is the
		 * exact failure this exists to end. Derived from the two columns it depends on, it cannot
		 * be set wrong and cannot drift from the data.
		 *
		 * The threshold is interpolated from `STANDING_SPAN_DAYS` so the rule has one home in
		 * TypeScript, testable by `classifyEventKind`, rather than a number buried in a migration.
		 * See src/standing.ts and docs/decisions/0013-standing-offers.md.
		 */
		kind: text('kind')
			.notNull()
			.generatedAlwaysAs(
				sql.raw(
					`case when ends_at is not null and ends_at - starts_at >= interval '${STANDING_SPAN_DAYS} days' then 'standing' else 'dated' end`
				)
			)
			.$type<EventKind>(),
		createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
		updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow()
	},
	(t) => [
		uniqueIndex('events_source_external_idx').on(t.sourceId, t.externalId),
		/*
		 * Every listing filters on this now, so it belongs in the index the listings already use
		 * rather than as a separate scan. Leading with `kind` because it has two values and the
		 * queries always pin it to one.
		 */
		index('events_kind_starts_at_idx').on(t.kind, t.startsAt),
		// Makes materialising idempotent: topping up a series can never double-write a day.
		uniqueIndex('events_series_starts_at_idx').on(t.seriesId, t.startsAt),
		index('events_starts_at_idx').on(t.startsAt),
		index('events_status_starts_at_idx').on(t.status, t.startsAt),
		/*
		 * Every duplicate pointing at a canonical row.
		 *
		 * Three things walk the group by this column and had no index to do it with: the source
		 * filter's EXISTS, the event page's "reported by" list, and now the source marks on every
		 * tile in a listing. The last one is per-row, so a sequential scan per tile is the
		 * difference between a listing that scales and one that quietly stops.
		 */
		index('events_duplicate_of_idx').on(t.duplicateOfId),
		index('events_categories_idx').using('gin', t.categories)
	]
);

/**
 * One field, on one event, filled by one submission that turned out to be about the same event.
 *
 * This is the record behind an enriched row, and it exists for three reasons the columns on
 * `events` cannot serve:
 *
 * 1. **It is revertable.** A contributed value is authorised by `submitter_client_id`, a
 *    browser-local bearer token. Gap-filling keeps the damage bounded — nothing existing is ever
 *    replaced (see `contribution.ts`) — but "bounded" is only useful if the wrong poster on a real
 *    event can be found and undone, and that means knowing which column came from where.
 * 2. **It is credit.** Somebody photographed a poster and pasted a link for an event they did not
 *    submit and get nothing for. The event page names them the way it names an importing source,
 *    which is the only thing offered in exchange and the reason this happens at all.
 * 3. **It says whether the idea works.** `applied` false rows are contributions the canonical row
 *    already had covered — a second, independent human account of a live event, which is the one
 *    corroboration signal nothing else in the system writes down.
 *
 * One row per field rather than one row per contribution with a JSON blob: the questions asked of
 * this table are "where did this event's poster come from" and "what has this browser contributed",
 * both of which are a field lookup, and neither of which should need JSON extraction to answer.
 */
export const eventContributions = pgTable(
	'event_contributions',
	{
		id: serial('id').primaryKey(),
		/** The canonical event that was improved. */
		eventId: integer('event_id')
			.notNull()
			.references(() => events.id, { onDelete: 'cascade' }),
		/**
		 * The submission that offered it — itself an `events` row, `rejected` and pointing at
		 * `event_id` through `duplicate_of_id`.
		 *
		 * Cascading, and that is the right behaviour rather than a loss: the submission expires
		 * after 48 hours like any other unapproved row, and once it is gone this row's provenance
		 * is a client id with nothing behind it. What was *written* stays on the event.
		 */
		submissionId: integer('submission_id')
			.notNull()
			.references(() => events.id, { onDelete: 'cascade' }),
		/** Which browser. The same opaque id the hearts and the queue use; never a login. */
		clientId: text('client_id'),
		/** The column that was filled — a `ContributableField` from core's `contribution.ts`. */
		field: text('field').notNull(),
		/**
		 * What it was set to, as text.
		 *
		 * Stored even for a redundant offer, because that is the corroboration: knowing somebody
		 * independently gave us the same Facebook link is worth more than knowing they gave us
		 * *a* link. An instant is written as an ISO string — this column is evidence to read, not
		 * a value anything queries by.
		 */
		value: text('value').notNull(),
		/**
		 * Did this actually change the event?
		 *
		 * False when the canonical row already held something. Recorded rather than discarded — see
		 * reason 3 above — and the reason this table is not simply "the list of writes".
		 */
		applied: boolean('applied').notNull().default(true),
		createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow()
	},
	(t) => [
		// "Where did this event's poster come from", and the event page's contributor credit.
		index('event_contributions_event_idx').on(t.eventId),
		// "What did this submission contribute" — the receipt and the queue both ask it.
		index('event_contributions_submission_idx').on(t.submissionId),
		/*
		 * One offer per field per submission.
		 *
		 * Makes the write idempotent, which matters because a contribution's poster arrives in a
		 * SECOND request — the browser uploads it after the verdict, exactly as it does for an
		 * approved submission — and a retried upload must not append a second `poster_url` row.
		 */
		uniqueIndex('event_contributions_submission_field_idx').on(t.submissionId, t.field)
	]
);

export type EventContribution = typeof eventContributions.$inferSelect;
export type NewEventContribution = typeof eventContributions.$inferInsert;

/**
 * One heart, from one browser, on one event.
 *
 * A row per (event, browser) rather than a counter column on `events`, because a counter cannot
 * answer the two questions this feature actually asks: has THIS reader already hearted it, and
 * what happens when they tap again. A bare increment double-counts a refresh and can never be
 * undone.
 *
 * `clientId` is a random identifier the browser makes for itself and keeps in localStorage. It is
 * not an account and not a person: no name, no email, no address, nothing derived from the device,
 * and nothing that survives clearing site data. Its whole job is to make the count a count of
 * browsers rather than of taps. See docs/decisions/0011-anonymous-hearts.md.
 *
 * That also makes the number soft on purpose. Someone determined can clear storage and heart
 * again, so this is a popularity signal and must never be presented as a vote or a headcount.
 */
export const eventHearts = pgTable(
	'event_hearts',
	{
		id: serial('id').primaryKey(),
		eventId: integer('event_id')
			.notNull()
			.references(() => events.id, { onDelete: 'cascade' }),
		/** Opaque, browser-generated, stored in localStorage. Never a login. */
		clientId: text('client_id').notNull(),
		createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow()
	},
	(t) => [
		// Hearting twice from one browser is one heart. This is what makes the write idempotent.
		uniqueIndex('event_hearts_event_client_idx').on(t.eventId, t.clientId),
		// Counting hearts per event is the only read, and it is on every listing.
		index('event_hearts_event_idx').on(t.eventId)
	]
);

/**
 * How many browsers have opened an event's page.
 *
 * A single counter per event, and deliberately NOT a row per reader.
 *
 * Hearts store one row per (event, browser) because a heart must be togglable and de-duplicable on
 * the server. A view needs neither. Storing the same shape here would build something we do not
 * have and should not want: a record, on our server, of which reader looked at which event — a
 * reading history, assembled from a page load rather than from anything the reader chose to do.
 *
 * So the browser decides whether a view is new (it remembers what it has already counted) and the
 * server keeps only the total. That makes the dedupe defeatable — clear your storage and you can
 * count again — and it is the right trade here: the cost of that abuse is a slightly inflated
 * number on a community events site, and the alternative costs every reader a browsing record.
 *
 * The number therefore means "how many browsers told us they opened this", which is what
 * /poppis/vist says it means.
 */
export const eventViews = pgTable(
	'event_views',
	{
		eventId: integer('event_id')
			.primaryKey()
			.references(() => events.id, { onDelete: 'cascade' }),
		views: integer('views').notNull().default(0),
		updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow()
	},
	// Ordering by views is the whole of /poppis/vist, and it is the only read that is not by id.
	(t) => [index('event_views_views_idx').on(t.views)]
);

export type EventView = typeof eventViews.$inferSelect;

/**
 * The same counter, split by day: how many browsers opened an event on each Oslo calendar day.
 *
 * `/poppis/vist` draws a trend from it — a sparkline, today's opens, a move in the ranking since
 * yesterday — which one running total cannot give. It keeps the promise `event_views` makes: a
 * count per event per day, never a row per reader, so it is no more a reading history than the
 * total is. Written in the same command as the total (`recordView`), and starts empty: history
 * before it existed is not recoverable, and is not invented.
 */
export const eventViewDays = pgTable(
	'event_view_days',
	{
		eventId: integer('event_id')
			.notNull()
			.references(() => events.id, { onDelete: 'cascade' }),
		/** The calendar day in Europe/Oslo, where the readers are. */
		day: date('day').notNull(),
		views: integer('views').notNull().default(0)
	},
	(t) => [primaryKey({ columns: [t.eventId, t.day] })]
);

/**
 * Page views and new visits per hour, on the Oslo clock. What `/statistikk` draws growth and
 * "when people come" from.
 *
 * Two counters and nothing else — no identifier, no page, no address. A page view is any page a
 * counted browser renders; a visit is the first of those in a browser session. See traffic.ts for
 * the whole privacy argument, and why a browser that opted out on /meg is never in here.
 */
export const trafficHours = pgTable(
	'traffic_hours',
	{
		/** The calendar day in Europe/Oslo. */
		day: date('day').notNull(),
		/** 0–23, Europe/Oslo. */
		hour: smallint('hour').notNull(),
		pageViews: integer('page_views').notNull().default(0),
		visits: integer('visits').notNull().default(0)
	},
	(t) => [primaryKey({ columns: [t.day, t.hour] })]
);

/**
 * New visits per day, counted by ONE coarse property at a time: where from, how long since the
 * last one, roughly where, and on what size of screen.
 *
 * One row per (day, facet, value). A visit adds one to four separate rows, and nothing records that
 * those four were the same visit — so no combination of properties can ever be read back, and a
 * table of counts cannot become a table of people. `value` is always one of the closed lists in
 * traffic.ts; the command refuses anything else.
 */
export const trafficFacets = pgTable(
	'traffic_facets',
	{
		day: date('day').notNull(),
		facet: text('facet', { enum: FACETS }).notNull(),
		value: text('value').notNull(),
		visits: integer('visits').notNull().default(0)
	},
	(t) => [primaryKey({ columns: [t.day, t.facet, t.value] })]
);

export type EventHeart = typeof eventHearts.$inferSelect;

export type Event = typeof events.$inferSelect;
export type NewEvent = typeof events.$inferInsert;
export type Venue = typeof venues.$inferSelect;
export type NewVenue = typeof venues.$inferInsert;
export type Source = typeof sources.$inferSelect;
export type Organizer = typeof organizers.$inferSelect;
/**
 * One row per verification check per event.
 *
 * The README promises the agent's reasoning is "auditable rather than a black box". That promise
 * is only real if the reasoning is stored: a verdict with no record of why is exactly the black box
 * we said we would not build. Every check writes a row, including the ones that pass.
 */
export const verifications = pgTable(
	'verifications',
	{
		id: serial('id').primaryKey(),
		eventId: integer('event_id')
			.notNull()
			.references(() => events.id, { onDelete: 'cascade' }),
		check: verificationCheckEnum('check').notNull(),
		verdict: verificationVerdictEnum('verdict').notNull(),
		/** 0–100. Low confidence routes to a human even when the verdict is `pass`. */
		confidence: integer('confidence').notNull().default(0),
		/** The agent's stated reasoning, in the reader's language. Shown, not just logged. */
		reasoning: text('reasoning').notNull(),
		/** Which model produced this, so a behaviour change is traceable to a model change. */
		model: text('model'),
		/** Set when a check is decided by code rather than a model — e.g. duplicate matching. */
		deterministic: boolean('deterministic').notNull().default(false),
		/**
		 * What the model call behind this check cost, when there was one.
		 *
		 * Both null for every rule check, and for every check a rule refused before the model was
		 * reached — which is the honest reading rather than a gap: a submission stopped by coverage
		 * cost nothing to stop. Null rather than zero for the same reason `/datasamling` shows what
		 * a run actually did instead of what a config file says it should: an unknown and a measured
		 * nothing are different facts, and averaging them together would quietly flatter us.
		 *
		 * Recorded by middleware in `services/verifier/src/verifier/llm.py`, which is the only thing
		 * that can see a model call, and reported back on the verdict because the verifier has no
		 * database of its own. Published on /datasamling: the page can say exactly how each source
		 * is collected and, until now, nothing at all about what the agents did.
		 */
		durationMs: integer('duration_ms'),
		/** Total tokens for that call. Null when the provider did not report usage — never guessed. */
		tokens: integer('tokens'),
		createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow()
	},
	(t) => [
		index('verifications_event_idx').on(t.eventId),
		// The aggregate /datasamling draws: every row for one check, newest first.
		index('verifications_check_created_idx').on(t.check, t.createdAt)
	]
);

/**
 * The day's picks: a handful of upcoming events chosen for being unlike the rest of the listing.
 *
 * Stored rather than computed on read, for two reasons that both matter. The obvious one is cost —
 * a model runs once a night, not once a visitor. The load-bearing one is that a selection which
 * changed between two page loads would not be a selection: somebody who sends a friend a link to
 * "what the kurator picked" has to find the same three events there.
 *
 * `forDate` is the day the selection belongs to, and with `eventId` it is unique — which is what
 * makes the nightly call idempotent. A second POST on the same day finds these rows and returns
 * them without asking a model anything.
 *
 * What is NOT here is as deliberate as what is: no score, no count, nothing ordinal beyond `rank`,
 * which is the order the model gave and not a measure of anything. Hearts and views never reach
 * the selection at all — see `services/verifier/src/verifier/kurator.py` and ADR 0018.
 */
export const curatorPicks = pgTable(
	'curator_picks',
	{
		id: serial('id').primaryKey(),
		/** The day this selection is for, local. A date, not an instant: it names a day, not a moment. */
		forDate: date('for_date', { mode: 'string' }).notNull(),
		eventId: integer('event_id')
			.notNull()
			.references(() => events.id, { onDelete: 'cascade' }),
		/** The order the picker gave. Not a score, and never rendered as one. */
		rank: integer('rank').notNull(),
		/** One sentence in Nynorsk on why this one stands out. Shown to readers, not just logged. */
		reason: text('reason').notNull(),
		/** Which model chose it, so a change in the picks is traceable to a change in the model. */
		model: text('model'),
		createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow()
	},
	(t) => [
		// One row per event per day: this is what makes a second call on the same day a no-op.
		uniqueIndex('curator_picks_date_event_idx').on(t.forDate, t.eventId),
		// The only read is "today's picks, in order".
		index('curator_picks_date_idx').on(t.forDate)
	]
);

export type CuratorPick = typeof curatorPicks.$inferSelect;
export type NewCuratorPick = typeof curatorPicks.$inferInsert;

export type IngestRun = typeof ingestRuns.$inferSelect;
export type IngestJob = typeof ingestJobs.$inferSelect;
export type Verification = typeof verifications.$inferSelect;
export type NewVerification = typeof verifications.$inferInsert;
export type NewIngestRun = typeof ingestRuns.$inferInsert;
