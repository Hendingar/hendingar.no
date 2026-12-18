import { command, form, query } from '$app/server';
import { invalid } from '@sveltejs/kit';
import { z } from 'zod';
import { and, asc, desc, eq, gte, inArray, isNull, lte, ne, or, sql } from 'drizzle-orm';
import {
	eventContributions,
	eventSeries,
	events,
	organizers,
	sources,
	venues,
	verifications
} from '@hendingar/core/schema';
import { clientIdSchema, eventFormSchema } from '@hendingar/core/validation';
import { eventCategories, normaliseCategories } from '@hendingar/core/taxonomy';
import { instantToZonedWallClock, zonedWallClockToInstant } from '@hendingar/core/datetime';
import { DUPLICATE_WINDOW_MS, comparePair } from '@hendingar/core/consolidate';
import {
	CONTRIBUTION_SUGGESTION_THRESHOLD,
	type ContributableField,
	type ContributableFields,
	contributionOutcome,
	describeFields,
	isContributableField,
	planContribution
} from '@hendingar/core/contribution';
import { titleSimilarity } from '@hendingar/core/similarity';
import type { EventForm } from '@hendingar/core/validation';
import { submissionCutoff } from '@hendingar/core/submissions';
import { eventPath } from '@hendingar/core/slug';
import {
	HORIZON_WEEKS,
	RECURRENCE_FREQUENCIES,
	describeRecurrence,
	expandRecurrence,
	type Recurrence,
	type Weekday
} from '@hendingar/core/recurrence';
import { db } from './server/db';
import {
	extractPage,
	suggestCrop,
	verifierEnabled,
	verifyEvent,
	type AgentCall
} from './server/verifier';
import { fetchPublicPage, isPublicImage, type SafeFetchFailure } from './server/safe-fetch';
import { refusedByHost } from './server/refusing-hosts';
import { allow, TOO_MANY } from './server/limits';
import { extractEventFromPage } from './server/page-event';

/**
 * Event submission — the form, the photo shortcut, and the verification that gates both.
 *
 * A submitted event is never published on the model's say-so alone. It is stored, every check
 * records its reasoning in `verifications`, and only a unanimous confident pass publishes
 * directly. Everything else waits for a person. See services/verifier/README.md.
 */

/**
 * Is this event already here?
 *
 * Asked as soon as the date, time and title are known — which after an extraction is before the
 * person has filled in anything at all. Finding out at the end, having typed a description and a
 * venue, is the worst possible moment to learn the work was unnecessary.
 *
 * The comparison is the same `comparePair` that `pnpm consolidate` uses across sources, so what
 * counts as a duplicate on submission is what counts as a duplicate everywhere else. A submission
 * has no `sourceId`, which is exactly right here: the rule that a source never duplicates itself
 * is about repeat sessions of one calendar, and a person sending in a poster is not that.
 */
const duplicateProbeSchema = z.object({
	title: z.string().trim().min(1).max(300),
	/** Local date and time as the form holds them, resolved against the venue's zone. */
	date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
	startTime: z.string().regex(/^\d{2}:\d{2}$/),
	timeZone: z.string().trim().min(1).max(64),
	venueName: z.string().trim().max(200).nullable().default(null)
});

export const findDuplicate = query(duplicateProbeSchema, async (probe) => {
	const startsAt = zonedWallClockToInstant(probe.date, probe.startTime, probe.timeZone);

	/*
	 * Shortlist in SQL, decide in code.
	 *
	 * The window is the same hour `consolidate` allows, widened by nothing: a day would offer the
	 * Wednesday showing of a play as a duplicate of the Tuesday one, which is a different evening
	 * with different tickets.
	 */
	const from = new Date(startsAt.getTime() - DUPLICATE_WINDOW_MS);
	const to = new Date(startsAt.getTime() + DUPLICATE_WINDOW_MS);

	const candidates = await db()
		.select({
			id: events.id,
			sourceId: events.sourceId,
			// So a submission naming the building can still meet the row a venue filed under a room.
			sourceSlug: sources.slug,
			title: events.title,
			startsAt: events.startsAt,
			venueName: venues.name,
			posterUrl: events.posterUrl,
			venueTimeZone: venues.timezone,
			/*
			 * What the row is missing, fetched with the match rather than in a second call.
			 *
			 * The probe already runs the moment a title and a date exist, which is the earliest
			 * anybody could be told anything. Telling them "we have this one" and making the
			 * useful half — "and it has no poster, which you are holding" — a separate round trip
			 * would put the invitation a request behind the refusal it replaces.
			 */
			description: events.description,
			endsAt: events.endsAt,
			ctaUrl: events.ctaUrl,
			sourceUrl: events.sourceUrl,
			organizerName: organizers.name
		})
		.from(events)
		.leftJoin(venues, eq(events.venueId, venues.id))
		.leftJoin(sources, eq(events.sourceId, sources.id))
		.leftJoin(organizers, eq(events.organizerId, organizers.id))
		.where(
			and(
				gte(events.startsAt, from),
				lte(events.startsAt, to),
				eq(events.status, 'published'),
				// Only canonical rows: offering someone a duplicate OF a duplicate is a maze.
				isNull(events.duplicateOfId)
			)
		)
		.limit(50);

	const probeCandidate = {
		id: -1,
		sourceId: null,
		// A person, not a calendar — so no room name is resolved on their behalf. See the same
		// note on the probe in `submitEvent`.
		sourceSlug: null,
		title: probe.title,
		startsAt,
		venueName: probe.venueName
	};

	let best: {
		id: number;
		title: string;
		startsAt: Date;
		venueName: string | null;
		venueTimeZone: string | null;
		posterUrl: string | null;
		path: string;
		score: number;
		/** What this row lacks, so the offer can name it instead of asking for help in general. */
		gaps: readonly ContributableField[];
	} | null = null;

	for (const candidate of candidates) {
		const verdict = comparePair(probeCandidate, candidate);
		if (!verdict.same) continue;
		if (best && best.score >= verdict.score) continue;
		best = {
			id: candidate.id,
			title: candidate.title,
			startsAt: candidate.startsAt,
			venueName: candidate.venueName,
			venueTimeZone: candidate.venueTimeZone,
			posterUrl: candidate.posterUrl,
			path: eventPath(candidate.id, candidate.title),
			score: verdict.score,
			// Offered nothing, so the plan reports gaps only — which is the question here.
			gaps: planContribution(candidate, {}).gaps
		};
	}

	return best;
});

/**
 * The event somebody has offered to improve, and what improving it would mean.
 *
 * Read when the form opens in contribution mode, and it does two jobs. It gives the form the
 * identity fields to show as fixed — the title, time and place are the canonical row's, and are not
 * the contributor's to change — and it names the gaps, so the fields that would actually land are
 * the ones marked worth filling in.
 *
 * Deliberately public, unlike `submissionDraft` and `submissionVerdict`: this describes a published
 * event, which anybody can already read at its own URL. There is nothing here to scope to a
 * browser, and scoping it would only mean an unauthenticated visitor could not be offered the one
 * thing this feature exists to offer.
 */
export const contributionTarget = query(
	z.object({ id: z.number().int().positive() }),
	async ({ id }) => {
		const [row] = await db()
			.select({
				id: events.id,
				title: events.title,
				startsAt: events.startsAt,
				endsAt: events.endsAt,
				category: events.category,
				categories: events.categories,
				description: events.description,
				posterUrl: events.posterUrl,
				sourceUrl: events.sourceUrl,
				ctaUrl: events.ctaUrl,
				organizerName: organizers.name,
				venueName: venues.name,
				venueMunicipality: venues.municipality,
				venueTimeZone: venues.timezone,
				sourceName: sources.name
			})
			.from(events)
			.leftJoin(venues, eq(events.venueId, venues.id))
			.leftJoin(organizers, eq(events.organizerId, organizers.id))
			.leftJoin(sources, eq(events.sourceId, sources.id))
			.where(
				and(
					eq(events.id, id),
					// Published only. An unpublished row is not something to send strangers at.
					eq(events.status, 'published'),
					// And canonical: improving a duplicate would write to a row nothing renders.
					isNull(events.duplicateOfId)
				)
			)
			.limit(1);

		if (!row) return null;

		const zone = row.venueTimeZone ?? 'Europe/Oslo';
		const start = instantToZonedWallClock(row.startsAt, zone);

		return {
			id: row.id,
			title: row.title,
			path: eventPath(row.id, row.title),
			startsAt: row.startsAt,
			category: row.category,
			categories: eventCategories(row.category, row.categories),
			/* The wall clock, in the venue's zone — the form's fields are a date and a time. */
			date: start.date,
			startTime: start.time,
			venueName: row.venueName ?? '',
			municipality: row.venueMunicipality ?? '',
			venueTimeZone: zone,
			sourceName: row.sourceName,
			posterUrl: row.posterUrl,
			gaps: planContribution(row, {}).gaps
		};
	}
);

export type ContributionTarget = NonNullable<Awaited<ReturnType<typeof contributionTarget>>>;

/**
 * Which published events this submission could improve instead of sitting in the queue.
 *
 * Derived when asked, not stored, and that is the point. A submission held back by an *uncertain*
 * duplicate check has no `duplicate_of_id` — the server's own comparison said "not the same", which
 * is why it was `declined` rather than `duplicate` — so the candidate it was compared against was
 * computed and thrown away. Recomputing it costs one indexed query and needs no column, and it
 * works for every submission already sitting in a queue from before any of this existed.
 *
 * Looser than the rule that decides, on purpose: see `CONTRIBUTION_SUGGESTION_THRESHOLD`. And
 * ordered by resemblance rather than filtered to one, because the sender is the one who knows —
 * two showings of the same play score alike and only they can say which evening they meant.
 *
 * Scoped to this browser like every other view of somebody's own submission. The events it names
 * are public; which submission is being matched against them is not.
 */
export const contributionCandidates = query(
	z.object({
		id: z.number().int().positive(),
		clientId: clientIdSchema
	}),
	async ({ id, clientId }) => {
		const database = db();
		const [submission] = await database
			.select({
				id: events.id,
				title: events.title,
				startsAt: events.startsAt,
				venueName: venues.name
			})
			.from(events)
			.leftJoin(venues, eq(events.venueId, venues.id))
			.where(
				and(
					eq(events.id, id),
					eq(events.submitterClientId, clientId),
					/*
					 * Not a published event, and not one that has already contributed.
					 *
					 * A submission on the site has nothing to contribute to — it IS the event — and
					 * offering to fold it into another row would be an unpublish dressed up as a
					 * favour. One that has contributed is finished, and re-offering it would invite
					 * a second contribution that deletes the record of the first.
					 */
					revisable(),
					gte(events.updatedAt, submissionCutoff())
				)
			)
			.limit(1);

		if (!submission) return [];

		/* The same ±24h shortlist `submitEvent` builds, so the offer and the write agree. */
		const from = new Date(submission.startsAt.getTime() - CONTRIBUTION_WINDOW_MS);
		const to = new Date(submission.startsAt.getTime() + CONTRIBUTION_WINDOW_MS);

		const candidates = await database
			.select({
				id: events.id,
				title: events.title,
				startsAt: events.startsAt,
				description: events.description,
				endsAt: events.endsAt,
				posterUrl: events.posterUrl,
				sourceUrl: events.sourceUrl,
				ctaUrl: events.ctaUrl,
				organizerName: organizers.name,
				venueName: venues.name,
				venueTimeZone: venues.timezone,
				sourceName: sources.name
			})
			.from(events)
			.leftJoin(venues, eq(events.venueId, venues.id))
			.leftJoin(organizers, eq(events.organizerId, organizers.id))
			.leftJoin(sources, eq(events.sourceId, sources.id))
			.where(
				and(
					gte(events.startsAt, from),
					lte(events.startsAt, to),
					eq(events.status, 'published'),
					isNull(events.duplicateOfId),
					/* Never itself, however the ids happen to line up. */
					ne(events.id, submission.id)
				)
			)
			.limit(50);

		return (
			candidates
				.map((candidate) => ({
					id: candidate.id,
					title: candidate.title,
					path: eventPath(candidate.id, candidate.title),
					startsAt: candidate.startsAt,
					venueName: candidate.venueName,
					venueTimeZone: candidate.venueTimeZone,
					sourceName: candidate.sourceName,
					gaps: planContribution(candidate, {}).gaps,
					score: titleSimilarity(submission.title, candidate.title)
				}))
				.filter((candidate) => candidate.score >= CONTRIBUTION_SUGGESTION_THRESHOLD)
				.sort((a, b) => b.score - a.score)
				/*
				 * Three at most. This is a question, and a question with fifteen answers is a list to
				 * work through — the sender is being asked to recognise their own event, not to audit
				 * the database.
				 */
				.slice(0, 3)
		);
	}
);

export type ContributionCandidate = Awaited<ReturnType<typeof contributionCandidates>>[number];

/**
 * This browser's own submissions, and why each one did or did not go out.
 *
 * The queue is per-browser and needs no account: `clientId` is the same opaque, browser-generated
 * value the hearts use. It answers "show me mine" and nothing else — see the column comment in
 * schema.ts for why that is a proportionate amount of security for an unpublished event listing.
 *
 * Approved submissions are included on purpose. A queue that only ever shows failures teaches
 * people the system is a wall; showing the ones that went out is what makes the list a record of
 * what they contributed.
 */
export const mySubmissions = query(
	z.object({
		clientId: clientIdSchema
	}),
	async ({ clientId }) => {
		const database = db();
		const rows = await database
			.select({
				id: events.id,
				title: events.title,
				description: events.description,
				category: events.category,
				categories: events.categories,
				startsAt: events.startsAt,
				endsAt: events.endsAt,
				status: events.status,
				outcome: events.submissionOutcome,
				method: events.submissionMethod,
				sourceUrl: events.sourceUrl,
				ctaUrl: events.ctaUrl,
				notes: events.verificationNotes,
				appealedAt: events.appealedAt,
				appealText: events.appealText,
				appealVerdicts: events.appealVerdicts,
				createdAt: events.createdAt,
				updatedAt: events.updatedAt,
				duplicateOfId: events.duplicateOfId,
				venueName: venues.name,
				venueMunicipality: venues.municipality,
				venueTimeZone: venues.timezone
			})
			.from(events)
			.leftJoin(venues, eq(events.venueId, venues.id))
			.where(
				and(
					eq(events.submitterClientId, clientId),
					// Occurrences of a series share a submission; show the anchor, not thirty rows.
					isNull(events.seriesId),
					/*
					 * Past its two days, and already gone as far as anyone can tell.
					 *
					 * Filtered on read as well as swept in the nightly job, so the page never lists
					 * something that no longer exists in any meaningful sense.
					 */
					visibleToSender()
				)
			)
			.orderBy(desc(events.updatedAt))
			.limit(50);

		if (rows.length === 0) return [];

		/*
		 * The reasoning, in one query rather than one per row.
		 *
		 * The whole point of the page is answering "why", so the checks are not optional detail —
		 * fetching them lazily would mean the page renders the question and not the answer.
		 */
		const ids = rows.map((r) => r.id);
		const allChecks = await database
			.select({
				eventId: verifications.eventId,
				check: verifications.check,
				verdict: verifications.verdict,
				confidence: verifications.confidence,
				reasoning: verifications.reasoning,
				deterministic: verifications.deterministic,
				model: verifications.model
			})
			.from(verifications)
			.where(inArray(verifications.eventId, ids))
			.orderBy(asc(verifications.id));

		const duplicateIds = rows.map((r) => r.duplicateOfId).filter((id): id is number => id !== null);
		const duplicates = duplicateIds.length
			? await database
					.select({ id: events.id, title: events.title })
					.from(events)
					.where(inArray(events.id, duplicateIds))
			: [];

		/*
		 * What each contribution actually changed, in one query rather than one per row.
		 *
		 * The queue is where somebody looks to see whether their work counted, and for a
		 * contribution the row itself cannot say: it is `rejected` like every refusal, because it
		 * is not a listing. Without this the page would show a contribution as indistinguishable
		 * from a rejection, which is the opposite of what happened.
		 */
		const allContributions = await database
			.select({
				submissionId: eventContributions.submissionId,
				field: eventContributions.field,
				applied: eventContributions.applied
			})
			.from(eventContributions)
			.where(inArray(eventContributions.submissionId, ids))
			.orderBy(asc(eventContributions.id));

		return rows.map((row) => {
			const dupe = duplicates.find((d) => d.id === row.duplicateOfId);
			const mine = allContributions.filter((c) => c.submissionId === row.id);
			return {
				...row,
				path: eventPath(row.id, row.title),
				checks: allChecks.filter((c) => c.eventId === row.id),
				duplicateOf: dupe ? { title: dupe.title, path: eventPath(dupe.id, dupe.title) } : null,
				contributed: mine
					.filter((c) => c.applied)
					.map((c) => c.field)
					.filter(isContributableField)
			};
		});
	}
);

export type QueuedSubmission = Awaited<ReturnType<typeof mySubmissions>>[number];

/**
 * One submission, in the shape the form holds it, so a revision opens filled in.
 *
 * `/send-inn?rett=<id>` used to open an empty form: the id travelled, so the server knew which row
 * to replace, but nobody had told the *fields* anything — which meant revising a submission because
 * one date was wrong required retyping all ten of the others. That made the whole refinement loop
 * something people would abandon rather than use.
 *
 * Scoped to this browser and to rows that are not published, exactly as the revision itself is: the
 * form must never become a way to read back somebody else's draft.
 */
export const submissionDraft = query(
	z.object({
		id: z.number().int().positive(),
		clientId: clientIdSchema
	}),
	async ({ id, clientId }) => {
		const database = db();
		const [row] = await database
			.select({
				id: events.id,
				title: events.title,
				description: events.description,
				category: events.category,
				categories: events.categories,
				startsAt: events.startsAt,
				endsAt: events.endsAt,
				sourceUrl: events.sourceUrl,
				ctaUrl: events.ctaUrl,
				/*
				 * Only the hotlinked kind survives a revision, and `posterRightsVerified` is what
				 * tells them apart: false is a picture on the source's own server that came in with
				 * a pasted link, true is a photograph we re-hosted — and the second only ever
				 * exists on an approved row, which is not revisable anyway.
				 *
				 * Carried because losing it would repeat the bug the photo path already had: a
				 * read that failed took the picture down with it, so somebody who did everything
				 * right ended up with a generated tile.
				 */
				posterUrl: events.posterUrl,
				posterRightsVerified: events.posterRightsVerified,
				method: events.submissionMethod,
				seriesId: events.seriesId,
				venueName: venues.name,
				venueMunicipality: venues.municipality,
				venueTimeZone: venues.timezone,
				organizerName: organizers.name
			})
			.from(events)
			.leftJoin(venues, eq(events.venueId, venues.id))
			.leftJoin(organizers, eq(events.organizerId, organizers.id))
			.where(
				and(
					eq(events.id, id),
					eq(events.submitterClientId, clientId),
					revisable(),
					// Still inside its window; an expired row is gone as far as /kø is concerned.
					gte(events.updatedAt, submissionCutoff())
				)
			)
			.limit(1);

		if (!row) return null;

		/*
		 * The instant back to the wall clock somebody typed.
		 *
		 * In the venue's zone, never the server's — a 20:00 concert read back in UTC puts 18:00 in
		 * the box, and the person "corrects" a time that was right.
		 */
		const zone = row.venueTimeZone ?? 'Europe/Oslo';
		const start = instantToZonedWallClock(row.startsAt, zone);
		const end = row.endsAt ? instantToZonedWallClock(row.endsAt, zone) : null;

		/*
		 * A recurring submission's rule is reconstructed from the series, not from the row.
		 *
		 * The occurrences are ordinary events and carry no rule of their own; the series is where
		 * "every Thursday until June" actually lives. Without this a weekly submission would come
		 * back as a single date and quietly lose its repetition on the next send.
		 */
		let recurrence: {
			// Typed from core's list, not written out: a new frequency must not need a second edit
			// here to reach the form (CLAUDE.md rule 1).
			repeats: (typeof RECURRENCE_FREQUENCIES)[number];
			repeatWeekdays: string[];
			repeatNth: string;
			repeatUntil: string;
		} | null = null;

		if (row.seriesId !== null) {
			const [series] = await database
				.select({
					freq: eventSeries.freq,
					weekdays: eventSeries.weekdays,
					nth: eventSeries.nth,
					until: eventSeries.until
				})
				.from(eventSeries)
				.where(eq(eventSeries.id, row.seriesId))
				.limit(1);
			if (series) {
				recurrence = {
					repeats: series.freq,
					repeatWeekdays: series.weekdays.map(String),
					repeatNth: series.nth === null ? '' : String(series.nth),
					repeatUntil: series.until ?? ''
				};
			}
		}

		/*
		 * Annotated, not inferred.
		 *
		 * Inside an object literal TypeScript widens `'nei'` to `string`, and the form's field is a
		 * union — so the value arrives at `f.set` as the wrong type with no cast available to us
		 * (CLAUDE.md rule 4). A named const with a declared type keeps the literal union intact.
		 */
		const repeats: (typeof RECURRENCE_FREQUENCIES)[number] | 'nei' = recurrence?.repeats ?? 'nei';

		const draftCategories = eventCategories(row.category, row.categories);

		return {
			id: row.id,
			title: row.title,
			description: row.description ?? '',
			category: draftCategories[0]!,
			extraCategories: draftCategories.slice(1),
			date: start.date,
			startTime: start.time,
			endTime: end?.time ?? '',
			venueName: row.venueName ?? '',
			municipality: row.venueMunicipality ?? '',
			organizerName: row.organizerName ?? '',
			sourceUrl: row.sourceUrl ?? '',
			ctaUrl: row.ctaUrl ?? '',
			/** The linked page's picture, to put back in the box. Never one of ours. */
			posterSourceUrl: row.posterRightsVerified ? '' : (row.posterUrl ?? ''),
			method: row.method,
			timeZone: zone,
			repeats,
			repeatWeekdays: recurrence?.repeatWeekdays ?? [],
			repeatNth: recurrence?.repeatNth ?? '',
			repeatUntil: recurrence?.repeatUntil ?? ''
		};
	}
);

export type SubmissionDraft = NonNullable<Awaited<ReturnType<typeof submissionDraft>>>;

/**
 * One submission's verdict, in the shape the panel renders.
 *
 * The verdict used to exist only as the return value of the form call, which meant it lived in
 * component state and nowhere else: a reload lost it, the back button lost it, and there was no URL
 * for "the answer I was just given". `/send-inn/kvittering/<id>` is that URL, and this is what it
 * reads.
 *
 * Scoped to this browser exactly as the draft query is. The id is a bearer token, not a credential,
 * so it names which row to look at and the client id decides whether we may.
 */
export const submissionVerdict = query(
	z.object({
		id: z.number().int().positive(),
		clientId: clientIdSchema
	}),
	async ({ id, clientId }) => {
		const database = db();
		const [row] = await database
			.select({
				id: events.id,
				title: events.title,
				status: events.status,
				outcome: events.submissionOutcome,
				summary: events.verificationNotes,
				sourceUrl: events.sourceUrl,
				/*
				 * Only ever set for an approved submission — see routes/ko/[id]/bilete.
				 *
				 * So a verdict page reached by reload shows the picture when we kept it and shows
				 * nothing when we did not, which is the promise the copy makes either way.
				 */
				posterUrl: events.posterUrl,
				duplicateOfId: events.duplicateOfId
			})
			.from(events)
			.where(
				and(
					eq(events.id, id),
					eq(events.submitterClientId, clientId),
					// Expired is gone, here as everywhere else the sender can see their own work.
					visibleToSender()
				)
			)
			.limit(1);

		if (!row) return null;

		const checks = await database
			.select({
				check: verifications.check,
				verdict: verifications.verdict,
				confidence: verifications.confidence,
				reasoning: verifications.reasoning,
				deterministic: verifications.deterministic,
				model: verifications.model
			})
			.from(verifications)
			.where(eq(verifications.eventId, row.id))
			.orderBy(asc(verifications.id));

		let duplicateOf = null;
		if (row.duplicateOfId !== null) {
			const [existing] = await database
				.select({
					id: events.id,
					title: events.title,
					startsAt: events.startsAt,
					venueName: venues.name,
					venueTimeZone: venues.timezone
				})
				.from(events)
				.leftJoin(venues, eq(events.venueId, venues.id))
				.where(eq(events.id, row.duplicateOfId))
				.limit(1);
			if (existing) {
				duplicateOf = {
					title: existing.title,
					path: eventPath(existing.id, existing.title),
					startsAt: existing.startsAt,
					venueName: existing.venueName,
					venueTimeZone: existing.venueTimeZone
				};
			}
		}

		/*
		 * What this submission actually changed on the event it improved.
		 *
		 * Read from the table rather than recomputed, and that distinction matters here: the poster
		 * lands in a second request *after* the verdict was returned, so a receipt reloaded a
		 * moment later is the only place the full answer exists. Recomputing the plan would report
		 * the gaps as they are now — after the fill — and say nothing was contributed.
		 */
		const contributions = await database
			.select({ field: eventContributions.field, applied: eventContributions.applied })
			.from(eventContributions)
			.where(eq(eventContributions.submissionId, row.id))
			.orderBy(asc(eventContributions.id));

		return {
			id: row.id,
			title: row.title,
			path: eventPath(row.id, row.title),
			/*
			 * `flagged` predates ADR 0012 and is mapped, not passed through.
			 *
			 * It meant "the human queue has this one". There is no human queue any more — nothing
			 * writes the value and no row carries it — but it is still in the Postgres enum,
			 * because removing an enum value is a subtractive migration and this repo does not do
			 * those (ADR 0010). To a sender it would have meant the same as pending: not out yet.
			 */
			status: row.status === 'flagged' ? ('pending' as const) : row.status,
			/* A row written before outcomes existed has none; the panel needs one of the four. */
			outcome: row.outcome ?? 'declined',
			summary: row.summary ?? '',
			sourceUrl: row.sourceUrl,
			posterUrl: row.posterUrl,
			duplicateOf,
			/** Fields this submission filled on the event it improved. */
			contributed: contributions
				.filter((c) => c.applied)
				.map((c) => c.field)
				.filter(isContributableField),
			/** Offered, and already there. Corroboration — see the table comment in schema.ts. */
			corroborated: contributions
				.filter((c) => !c.applied)
				.map((c) => c.field)
				.filter(isContributableField),
			checks
		};
	}
);

export type SubmissionVerdict = NonNullable<Awaited<ReturnType<typeof submissionVerdict>>>;

/** Is the photo shortcut available? The UI hides it rather than offering a broken button. */
/**
 * What this deployment can actually offer, asked once and rendered server-side.
 *
 * Both capabilities are the verifier being configured, and they are reported separately anyway: a
 * page that reads "ta eit bilete av plakaten" when nothing can read a poster is a broken promise,
 * and so is a button that cannot be pressed. If either ever grows its own switch, the callers do
 * not change.
 */
export const submissionCapabilities = query(async () => ({
	photo: verifierEnabled(),
	improve: verifierEnabled()
}));

const photoSchema = z.object({
	/** Base64 without the data: prefix. The browser downscales before sending. */
	imageBase64: z.string().min(100).max(8_000_000),
	mediaType: z.enum(['image/jpeg', 'image/png', 'image/webp']),
	/** The photographer's local date, so "laurdag 14." resolves to the right year. */
	today: z.string().regex(/^\d{4}-\d{2}-\d{2}$/)
});

/**
 * Where to cut the thumbnail out of an image that was never read.
 *
 * Asked by the browser after an event has been approved, and only for a picture that arrived
 * without a box: one attached to a form somebody filled in themselves, or one whose read failed.
 * The photo path already has a box — reading a poster returns it beside the fields — and asking
 * again would be a second model call for something we have.
 *
 * `null` is a perfectly good answer and the common one to plan for. The browser then takes a
 * centred landscape band of the whole image, so a submitted event gets the sender's own picture on
 * its card either way; the box only decides how well it is framed.
 */
export const cropSuggestion = command(
	photoSchema.omit({ today: true }),
	async ({ imageBase64, mediaType }) => {
		if (!allow('crop')) return null;
		// Never throws — see the note on `suggestCrop`. A thumbnail is not worth an error path in a
		// flow whose event is already published.
		return await suggestCrop(imageBase64, mediaType);
	}
);

/**
 * Read an event out of a page somebody pasted a link to.
 *
 * The third way in, beside the form and the photo. Most Norwegian event sites already publish
 * schema.org data — WordPress with Modern Events Calendar does, Hageselskapet's CMS does, the
 * ticketing platforms do — so for a great many links this is not a guess at all: it is what the
 * site itself asserts about its own event, which is better than anything read off a rendering.
 *
 * A `command` rather than a `query`, because it makes our server perform a request to an address
 * of the caller's choosing. That is a side effect with a security boundary around it — see
 * `server/safe-fetch.ts` — and it must not be something a crawler can trigger by following a link.
 *
 * Never throws. A link that cannot be read leaves the person exactly where they were, in front of
 * a form they can fill in themselves, which is the same promise the photo path makes.
 */
export const extractFromUrl = command(
	z.object({
		url: z.string().trim().min(1).max(2000),
		/*
		 * The reader's local date, from their browser.
		 *
		 * A page saying "laurdag 14." resolves against today, and the server's today is not
		 * necessarily theirs. The photo path passes the same argument for the same reason.
		 */
		today: z.string().regex(/^\d{4}-\d{2}-\d{2}$/)
	}),
	async ({ url, today }) => {
		if (!allow('link')) return { ok: false as const, error: TOO_MANY };
		const page = await fetchPublicPage(url);
		if (!page.ok) {
			return {
				ok: false as const,
				error:
					refusedByHost(url, page.reason, verifierEnabled()) ?? FETCH_FAILURE_MESSAGE[page.reason]
			};
		}

		const extraction = extractEventFromPage(page.html, page.url);
		/*
		 * The picture the page says is the event's, kept only if it really is a public image.
		 *
		 * Hotlinked, never copied: the rights are the source's, exactly as they are for every
		 * imported poster, and the row records `posterRightsVerified: false` to say so. A
		 * submission that carries a photograph the sender took is the other case entirely — that
		 * one we re-host, because they chose to give it to us.
		 */
		const imageUrl =
			extraction.imageUrl && (await isPublicImage(extraction.imageUrl))
				? extraction.imageUrl
				: null;

		/*
		 * Nothing structured on the page, so ask the model to read it.
		 *
		 * Only here, and never before: schema.org is what the site asserts about its own event, and
		 * a model reading the same page can only be less reliable and more expensive. This branch
		 * is the open web — a village hall's own page, a shop's news post — where nobody marked
		 * anything up.
		 *
		 * Failure is not an error. An unavailable verifier, a timeout, or a page that turns out not
		 * to be about an event at all each leave the person in front of a form they can fill in
		 * themselves, with their link kept. The same promise the photo path makes.
		 */
		if (extraction.source === 'none') {
			if (verifierEnabled()) {
				try {
					const draft = await extractPage(extraction.text, page.url, today);
					// Zero confidence is the model saying "this page is not an event". Believe it.
					if (draft.confidence > 0) {
						// The picture too: a page with no structured data still usually has an
						// `og:image`, and the model path has no less claim to it than JSON-LD does.
						return {
							ok: true as const,
							draft,
							sourceUrl: page.url,
							source: 'model' as const,
							imageUrl
						};
					}
				} catch {
					// Falls through to the message below, which is what we would have said anyway.
				}
			}
			return {
				ok: false as const,
				error:
					'Fann ingen hendingsdata på sida. Fyll inn skjemaet under — lenkja er teken vare på.',
				sourceUrl: page.url
			};
		}

		return {
			ok: true as const,
			draft: extraction.event,
			/* The URL we actually read, after redirects — not the one that was typed. */
			sourceUrl: page.url,
			source: extraction.source,
			imageUrl
		};
	}
);

/** One sentence per failure, in the second person, saying what to do next. */
const FETCH_FAILURE_MESSAGE: Record<SafeFetchFailure, string> = {
	scheme: 'Det ser ikkje ut som ei nettadresse. Lim inn ei http- eller https-lenkje.',
	'blocked-address': 'Den adressa kan vi ikkje hente. Bruk ei offentleg nettside.',
	unresolvable: 'Fann ikkje den nettstaden.',
	'too-many-redirects': 'Lenkja sende oss i ring. Prøv adressa til sjølve hendinga.',
	'too-large': 'Sida er for stor til å lese.',
	'not-html': 'Lenkja peikar ikkje på ei nettside. Lim inn adressa til hendinga.',
	unreachable: 'Fekk ikkje kontakt med nettstaden.',
	status: 'Nettstaden ville ikkje gje oss sida.'
};

function slugify(value: string): string {
	return value
		.toLowerCase()
		.replace(/æ/g, 'ae')
		.replace(/ø/g, 'oe')
		.replace(/å/g, 'aa')
		.normalize('NFD')
		.replace(/[̀-ͯ]/g, '')
		.replace(/[^a-z0-9]+/g, '-')
		.replace(/^-+|-+$/g, '')
		.slice(0, 120);
}

/** The local date `weeks` ahead of `from`, as YYYY-MM-DD. Pure date arithmetic, no timezone. */
function localDatePlusWeeks(from: string, weeks: number): string {
	const [y, m, d] = from.split('-').map(Number);
	const stamp = Date.UTC(y!, m! - 1, d!) + weeks * 7 * 86_400_000;
	return new Date(stamp).toISOString().slice(0, 10);
}

function toRecurrence(submission: {
	repeats: string;
	repeatWeekdays?: string[];
	repeatNth?: string;
	repeatUntil?: string;
}): Recurrence | null {
	if (submission.repeats === 'nei') return null;
	return {
		freq: submission.repeats as Recurrence['freq'],
		interval: 1,
		weekdays: (submission.repeatWeekdays ?? []).map(Number) as Weekday[],
		nth: submission.repeatNth ? Number(submission.repeatNth) : null,
		until: submission.repeatUntil ?? null
	};
}

/**
 * How far from the claimed start a contribution's target may sit.
 *
 * The same ±24h window `submitEvent` already shortlists duplicates in, and reused deliberately
 * rather than tightened: the offer is only ever made about a row from that shortlist, so the write
 * accepts exactly the set the reader was shown and nothing else.
 *
 * A coherence check, and honest about being a soft one — anybody can set their date to match. The
 * argument that makes this safe is not the window, it is that **a contribution grants strictly less
 * capability than the front door already grants.** Anyone, with no account, can publish a brand-new
 * event carrying any poster and any text; filling a null column on an existing row is a subset of
 * that, it is attributed in `event_contributions`, and it is undone by setting one column back to
 * null. If open submission is ever gated, this is gated by the same thing.
 */
const CONTRIBUTION_WINDOW_MS = 24 * 60 * 60 * 1000;

/**
 * Rows the sender may still see, and the two reasons a row outlives the 48-hour window.
 *
 * `published` is the site's content. `contributed` is the provenance of values now on somebody
 * else's published event — it is `rejected` like every non-listing row, but nothing is waiting on
 * anybody and deleting it would cascade the credit off the event page (see ADR 0014 and
 * `isExpiredSubmission`, which the sweep reads). Everything else is a draft, and a draft nobody
 * comes back to is deleted.
 *
 * One helper rather than the clause written out four times: `/kø`, the receipt, the draft loader
 * and the candidate probe all have to agree about what still exists, and a page listing something
 * the next sweep will remove is exactly the drift this prevents.
 */
function visibleToSender() {
	return or(
		eq(events.status, 'published'),
		eq(events.submissionOutcome, 'contributed'),
		gte(events.updatedAt, submissionCutoff())
	);
}

/**
 * A submission the sender may still edit.
 *
 * Never a published event — revising is a route onto the site, not a way to edit it — and never a
 * contribution: that row is the provenance of values already on another event, and revising it
 * deletes it (`event_contributions.submission_id` cascades), which would take the credit and the
 * ability to revert with it while the poster stayed exactly where it was.
 */
function revisable() {
	return and(ne(events.status, 'published'), ne(events.submissionOutcome, 'contributed'));
}

/** Written to `event_contributions.value`; an instant is evidence to read, not a value to query. */
function contributionValue(value: string | Date | null | undefined): string {
	if (value instanceof Date) return value.toISOString();
	return value ?? '';
}

/**
 * The shape both halves of `submitEvent` answer with.
 *
 * One type rather than a union, because the panel that renders it has to read `outcome`,
 * `duplicateOf` and `contributed` without first working out which path produced the result. A
 * union would push that discrimination into every component that touches a verdict.
 */
type SubmitResult = {
	status: 'published' | 'rejected';
	outcome: 'approved' | 'duplicate' | 'shady' | 'declined' | 'contributed';
	/** The submission this replaced, when it was a revision. Null for a first attempt. */
	revisedFrom: number | null;
	eventId: number | null;
	sourceUrl: string | null;
	/**
	 * The event we already had.
	 *
	 * The same field for a `duplicate` and for a `contributed`, because it is the same fact — the
	 * canonical row this submission is about. Only what happened next differs.
	 */
	duplicateOf: {
		title: string;
		path: string;
		startsAt: Date;
		venueName: string | null;
		venueTimeZone: string | null;
	} | null;
	/** Which of the canonical row's gaps this contribution actually filled. Empty otherwise. */
	contributed: readonly ContributableField[];
	/**
	 * Should the browser send the image it is holding?
	 *
	 * Computed here rather than inferred from the outcome, because two different situations want it
	 * and they have nothing else in common: an approved submission keeps its own poster, and a
	 * contribution to an event that has none fills that gap. Both are a second request to
	 * `/ko/<id>/bilete`; the endpoint works out which row it lands on.
	 */
	posterWanted: boolean;
	recommendation: 'publish' | 'review' | 'reject';
	summary: string;
	checks: Awaited<ReturnType<typeof verifyEvent>>['checks'];
};

/**
 * Improve an event we already have, from a submission about the same event.
 *
 * The path out of the dead end. Before this, a submission matching a published event was
 * `duplicate` — kept, credited to nobody, its photograph never uploaded — and one that merely
 * *resembled* one was `declined`, because `duplicate` is a blocking check and `uncertain` is not a
 * pass. In both cases the sender was holding exactly what the row was missing and had nowhere to
 * put it. See `@hendingar/core/contribution` for what may be filled and why only gaps.
 *
 * Nothing here publishes. The submission is stored as another report of the same event — `rejected`
 * with `duplicate_of_id` set, which is what an imported duplicate looks like — so every listing,
 * the day grouping and the iCal feed are untouched, and the canonical row simply has fewer nulls.
 */
async function contributeToEvent(
	submission: EventForm,
	startsAt: Date,
	endsAt: Date | null
): Promise<SubmitResult> {
	const database = db();
	const targetId = Number(submission.contributeTo);

	/** Everything a refusal has to answer with, so the three of them cannot drift apart. */
	const refuse = (summary: string): SubmitResult => ({
		status: 'rejected',
		/*
		 * `declined`, not `shady`. Nobody was trying anything: the event they offered to improve
		 * has been unpublished, merged, or is not the one they were looking at. Their own words are
		 * still in the form, and sending it as a new event is one click away.
		 */
		outcome: 'declined',
		revisedFrom: null,
		eventId: null,
		sourceUrl: submission.sourceUrl ?? null,
		duplicateOf: null,
		contributed: [],
		posterWanted: false,
		recommendation: 'review',
		summary,
		checks: []
	});

	const [target] = await database
		.select({
			id: events.id,
			title: events.title,
			startsAt: events.startsAt,
			endsAt: events.endsAt,
			description: events.description,
			posterUrl: events.posterUrl,
			sourceUrl: events.sourceUrl,
			ctaUrl: events.ctaUrl,
			venueId: events.venueId,
			organizerId: events.organizerId,
			organizerName: organizers.name,
			venueName: venues.name,
			venueMunicipality: venues.municipality,
			venueTimeZone: venues.timezone
		})
		.from(events)
		.leftJoin(venues, eq(events.venueId, venues.id))
		.leftJoin(organizers, eq(events.organizerId, organizers.id))
		.where(
			and(
				eq(events.id, targetId),
				// Published, so the write lands on a row somebody can actually read.
				eq(events.status, 'published'),
				// And canonical, or the fill would go to a row no listing renders.
				isNull(events.duplicateOfId)
			)
		)
		.limit(1);

	if (!target) {
		return refuse(
			'Hendinga du ville bidra til finst ikkje lenger, eller er slått saman med ei anna. Send inn som ei ny hending i staden.'
		);
	}

	/*
	 * The claimed event and the target have to be the same evening.
	 *
	 * The same window the duplicate shortlist uses, so the write accepts exactly the rows the
	 * reader could have been offered — see `CONTRIBUTION_WINDOW_MS` for why this is a coherence
	 * check rather than the thing making it safe.
	 */
	if (Math.abs(target.startsAt.getTime() - startsAt.getTime()) > CONTRIBUTION_WINDOW_MS) {
		return refuse(
			'Datoen din ligg for langt frå hendinga du ville bidra til, så vi tok det ikkje som same hending. Sjekk datoen, eller send inn som ei ny hending.'
		);
	}

	/*
	 * What is on offer, and what of it the row is missing.
	 *
	 * `posterUrl` is deliberately absent from the offer: at this moment the image is still in the
	 * browser, exactly as it is for any other submission, and it is uploaded only after a verdict.
	 * So it can never appear in `fill` here — it arrives in its own request, which is what
	 * `posterWanted` asks for.
	 */
	const offered = {
		description: submission.description,
		endsAt,
		organizerName: submission.organizerName,
		sourceUrl: submission.sourceUrl,
		ctaUrl: submission.ctaUrl,
		/*
		 * Present and undefined, not absent.
		 *
		 * `satisfies` keeps the precise value types while making the object total over
		 * `ContributableField`, so the record-writing below can index it by any field in the plan
		 * without a cast (CLAUDE.md rule 4) — and `planContribution` reads it as "not offered",
		 * which is the truth: the image is still in the browser.
		 */
		posterUrl: undefined
	} satisfies ContributableFields;
	const plan = planContribution(target, offered);

	/*
	 * Still verified, and the reasoning still stored.
	 *
	 * Text a stranger wrote is about to appear on a live event page, so plausibility is asked the
	 * same question it always asks. What changes is which answers can stop it: the duplicate check
	 * has already been answered — by a person, in the affirmative, which is why we are here — and
	 * normalisation is about a date and a place that this submission is not setting. So plausibility
	 * is the only check that decides anything on this path.
	 *
	 * The candidate list names the target, so the panel's duplicate reasoning describes the event
	 * being improved rather than reporting, confusingly, that nothing similar was found.
	 */
	const contribCategories = normaliseCategories(submission.category, submission.extraCategories);
	const verdict = await verifyEvent({
		title: submission.title,
		description: submission.description,
		category: contribCategories[0]!,
		categories: contribCategories,
		startsAt: startsAt.toISOString(),
		endsAt: endsAt?.toISOString() ?? null,
		venueName: submission.venueName,
		municipality: target.venueMunicipality ?? submission.municipality,
		organizerName: submission.organizerName,
		sourceUrl: submission.sourceUrl,
		candidates: [
			{
				id: target.id,
				title: target.title,
				startsAt: target.startsAt.toISOString(),
				venueName: target.venueName
			}
		],
		// Tell the verifier this is a contribution so expected duplicate/coverage rule failures do
		// not short-circuit the plausibility model check.
		contribution: true
	});

	/*
	 * Fail closed, matching `submitEvent` (ADR 0012).
	 *
	 * Checking only `plausibility?.verdict === 'fail'` let contributions land on a live event
	 * whenever the verifier was unavailable, over budget, or returned `uncertain` — and because
	 * `check_duplicate` matched the target row, `verify()` had been short-circuiting plausibility
	 * entirely. Only a confident `pass` may modify a published event; `uncertain` declines into
	 * `/ko` so the sender can retry once the check can run, and `fail` stays `shady`.
	 */
	const plausibility = verdict.checks.find((check) => check.check === 'plausibility');
	const outcome = contributionOutcome(plausibility);
	const allowed = outcome === 'contributed';

	/*
	 * An organiser row, only when its name is actually going to be used.
	 *
	 * Upserting it unconditionally would leave an organiser in the table for every contribution
	 * that named one the event already had — rows nothing points at, which is how a lookup table
	 * stops being trustworthy.
	 */
	let organizerId: number | undefined;
	if (allowed && plan.fill.includes('organizerName') && submission.organizerName) {
		const [organizer] = await database
			.insert(organizers)
			.values({ name: submission.organizerName, slug: slugify(submission.organizerName) })
			// Never renames a shared row: `slugify` folds case and punctuation, so "STORD KULTURHUS!!"
			// would otherwise relabel the organiser on every event it already runs. The no-op update
			// is only there so `returning` hands back the existing id.
			.onConflictDoUpdate({ target: organizers.slug, set: { name: sql`${organizers.name}` } })
			.returning({ id: organizers.id });
		organizerId = organizer?.id;
	}

	/* The columns to fill, built so a sixth contributable field cannot be added without deciding. */
	const patch: Partial<{
		description: string;
		endsAt: Date;
		sourceUrl: string;
		ctaUrl: string;
		organizerId: number;
	}> = {};

	if (allowed) {
		for (const field of plan.fill) {
			switch (field) {
				case 'description':
					if (offered.description) patch.description = offered.description;
					break;
				case 'endsAt':
					if (endsAt) patch.endsAt = endsAt;
					break;
				case 'sourceUrl':
					if (offered.sourceUrl) patch.sourceUrl = offered.sourceUrl;
					break;
				case 'ctaUrl':
					if (offered.ctaUrl) patch.ctaUrl = offered.ctaUrl;
					break;
				case 'organizerName':
					if (organizerId !== undefined) patch.organizerId = organizerId;
					break;
				case 'posterUrl':
					// Never reachable: the offer above carries no poster. Listed so the compiler
					// keeps asking, and so the reason is written where somebody would look.
					break;
				default: {
					const unhandled: never = field;
					throw new Error(`unhandled contributable field: ${String(unhandled)}`);
				}
			}
		}
	}

	const applied = allowed ? plan.fill.filter((field) => field !== 'posterUrl') : [];

	/*
	 * One transaction, because a half-applied contribution is unreadable.
	 *
	 * The canonical row's new values and the rows saying where they came from have to arrive
	 * together: an event holding a poster with no `event_contributions` row is a value nobody can
	 * attribute or revert, which is the one property making this safe.
	 */
	const written = await database.transaction(async (tx) => {
		/*
		 * A declined near-duplicate becoming a contribution consumes the draft it came from.
		 *
		 * This is the 854 case: the submission was `declined` because the duplicate check was
		 * uncertain, and `?rett=854&bidra=769` loads it back. Leaving the old row behind would show
		 * the sender a refusal sitting next to their contribution, counting down to deletion.
		 * Ownership is checked exactly as an ordinary revision checks it.
		 */
		let revising: number | null = null;
		if (submission.revisionOf && submission.clientId) {
			const [owned] = await tx
				.select({ id: events.id, seriesId: events.seriesId })
				.from(events)
				.where(
					and(
						eq(events.id, Number(submission.revisionOf)),
						eq(events.submitterClientId, submission.clientId),
						// Never a published event, and never a contribution — see `revisable`.
						revisable()
					)
				)
				.limit(1);
			if (owned) {
				revising = owned.id;
				if (owned.seriesId !== null) {
					await tx.delete(events).where(eq(events.seriesId, owned.seriesId));
				} else {
					await tx.delete(events).where(eq(events.id, owned.id));
				}
			}
		}

		const [created] = await tx
			.insert(events)
			.values({
				title: submission.title,
				description: submission.description,
				category: contribCategories[0]!,
				categories: contribCategories,
				startsAt,
				endsAt,
				/*
				 * The canonical row's venue, not one built from what was typed.
				 *
				 * A contribution must not invent a place. `venueName` is an identity field, so a
				 * contributor naming the building where the calendar named the room would otherwise
				 * create a second venue that nothing else ever uses — and geocoding would then be
				 * asked to resolve it.
				 */
				venueId: target.venueId,
				organizerId: organizerId ?? target.organizerId,
				sourceUrl: submission.sourceUrl,
				ctaUrl: submission.ctaUrl,
				status: 'rejected',
				submissionMethod: submission.method,
				submissionOutcome: outcome,
				submitterClientId: submission.clientId ?? null,
				/* Another report of the same event — the same column an imported duplicate uses. */
				duplicateOfId: target.id,
				verificationNotes: verdict.summary
			})
			.returning({ id: events.id });

		if (created) {
			await tx.insert(verifications).values(
				verdict.checks.map((check) => ({
					eventId: created.id,
					check: check.check,
					verdict: check.verdict,
					confidence: check.confidence,
					reasoning: check.reasoning,
					model: check.model,
					deterministic: check.deterministic,
					...costOf(verdict, check.check)
				}))
			);
		}

		if (created && allowed) {
			if (Object.keys(patch).length > 0) {
				await tx
					.update(events)
					.set({ ...patch, updatedAt: new Date() })
					.where(eq(events.id, target.id));
			}

			/*
			 * Both halves of the plan are recorded, and `applied` tells them apart.
			 *
			 * A redundant offer is not noise: it is a second, independent human account of a live
			 * event, which is the corroboration signal nothing else in this system writes down.
			 * See the table comment in schema.ts.
			 */
			const rows = [
				...applied.map((field) => ({
					eventId: target.id,
					submissionId: created.id,
					clientId: submission.clientId ?? null,
					field,
					value: contributionValue(offered[field]),
					applied: true
				})),
				...plan.redundant.map((field) => ({
					eventId: target.id,
					submissionId: created.id,
					clientId: submission.clientId ?? null,
					field,
					value: contributionValue(offered[field]),
					applied: false
				}))
			];
			if (rows.length > 0) await tx.insert(eventContributions).values(rows);
		}

		return { id: created?.id ?? null, revising };
	});

	/*
	 * What happened, said plainly enough to be worth reading.
	 *
	 * Three different things can have happened and they are not interchangeable: the row gained
	 * something, the row already had everything and gained a witness, or plausibility refused the
	 * text. Only the last is a no.
	 */
	const posterWanted = allowed && plan.gaps.includes('posterUrl');
	let summary: string;
	if (!allowed) {
		summary = plausibility?.reasoning || verdict.summary;
	} else if (applied.length > 0) {
		summary = `«${target.title}» fekk ${describeFields(applied)} frå deg.`;
	} else if (posterWanted) {
		summary = `Hendinga hadde alt det du skreiv. Manglar ho framleis bilete, er ditt det som blir brukt.`;
	} else {
		summary =
			'Hendinga hadde alt det du sende, så ingenting blei endra — men vi har notert at du stadfesta henne uavhengig.';
	}

	return {
		status: 'rejected',
		outcome,
		revisedFrom: written.revising,
		eventId: written.id,
		sourceUrl: submission.sourceUrl ?? null,
		duplicateOf: {
			title: target.title,
			path: eventPath(target.id, target.title),
			startsAt: target.startsAt,
			venueName: target.venueName,
			venueTimeZone: target.venueTimeZone
		},
		contributed: applied,
		posterWanted,
		recommendation: verdict.recommendation,
		summary,
		checks: verdict.checks
	};
}

/*
 * Annotated, so both paths are held to the same shape.
 *
 * Without it TypeScript infers a union of three object literals and the panel has to discriminate
 * before it can read `outcome` — and a field one branch forgets becomes a property that silently
 * does not exist on some results. `sourceUrl` was already missing from one of them.
 */
/**
 * What one check's model call cost, matched to the check by the agent's name.
 *
 * The verifier names each agent after the check it answers, so the join is on that name and not on
 * position — the two model checks run concurrently and come back in whichever order they finish.
 * A check with no matching call gets nothing written, which is every rule check and every check a
 * rule refused before the model was reached. Null rather than zero, deliberately: an unknown and a
 * measured nothing are different facts, and `/datasamling` averages only what was measured.
 */
function costOf(
	verdict: { calls: AgentCall[] },
	check: string
): { durationMs: number; tokens: number | null } | Record<string, never> {
	const call = verdict.calls.find((c) => c.agent === check);
	return call ? { durationMs: call.durationMs, tokens: call.tokens } : {};
}

export const submitEvent = form(eventFormSchema, async (submission): Promise<SubmitResult> => {
	/*
	 * Before anything is written or asked. A refusal here is an issue on the form rather than an
	 * error page, so what the person typed stays in the boxes for when they try again.
	 */
	if (!allow('submit')) invalid(TOO_MANY);
	const database = db();
	// A poster gives a wall clock, not an instant. Resolve it in the venue's zone, not the
	// server's — otherwise every deployment outside Norway stores the wrong time.
	const startsAt = zonedWallClockToInstant(
		submission.date,
		submission.startTime,
		submission.timeZone
	);
	const endsAt = submission.endTime
		? zonedWallClockToInstant(submission.date, submission.endTime, submission.timeZone)
		: null;

	/*
	 * The sender said this is an event we already have, so it improves that row instead.
	 *
	 * Branching here, before the venue is upserted and before anything is decided, because almost
	 * everything below is about creating a listing and a contribution creates none: no venue is
	 * invented from what was typed (the place is the canonical row's and is not the contributor's
	 * to change), no recurrence is expanded, and no row reaches any listing.
	 */
	if (submission.contributeTo) {
		return await contributeToEvent(submission, startsAt, endsAt);
	}

	// Shortlist possible duplicates in SQL — the database is better at searching than a model is,
	// and it keeps the model's job to the part that needs judgement.
	const dayBefore = new Date(startsAt.getTime() - 24 * 60 * 60 * 1000);
	const dayAfter = new Date(startsAt.getTime() + 24 * 60 * 60 * 1000);
	const candidates = await database
		.select({
			id: events.id,
			sourceId: events.sourceId,
			// So a submission naming the building can still meet the row a venue filed under a room.
			sourceSlug: sources.slug,
			title: events.title,
			startsAt: events.startsAt,
			venueName: venues.name
		})
		.from(events)
		.leftJoin(venues, eq(events.venueId, venues.id))
		.leftJoin(sources, eq(events.sourceId, sources.id))
		.where(
			and(
				gte(events.startsAt, dayBefore),
				lte(events.startsAt, dayAfter),
				/*
				 * Only what is actually on the site.
				 *
				 * Without this, a submission we rejected an hour ago counts as an event we "already
				 * have" — so the second attempt is told it is a duplicate of something invisible,
				 * and resubmitting a corrected version becomes impossible. It also made the e2e
				 * suite order-dependent, since each run found the previous run's row.
				 */
				eq(events.status, 'published'),
				// And never a duplicate of a duplicate: point at the row we would actually show.
				isNull(events.duplicateOfId)
			)
		)
		.limit(25);

	/*
	 * The duplicate decision is made here, not taken from the browser.
	 *
	 * `findDuplicate` runs the same comparison before the form so nobody wastes their time, but its
	 * answer is a courtesy to the reader and not evidence. Anything that decides whether a row is
	 * published has to be computed on the server from the values actually being stored.
	 *
	 * Same `comparePair` as `pnpm consolidate`, so a duplicate means one thing across the whole
	 * system rather than one thing on submission and another on import.
	 */
	const probe = {
		id: -1,
		sourceId: null,
		/*
		 * No slug, because a person is not a calendar. Somebody typing "Storsalen" has not said
		 * which town's Storsalen they mean — two buildings in this database answer to it — and
		 * resolving it on their behalf would merge their event into somebody else's.
		 */
		sourceSlug: null,
		title: submission.title,
		startsAt,
		venueName: submission.venueName
	};
	let duplicateOfId: number | null = null;
	let duplicateScore = 0;
	for (const candidate of candidates) {
		const pair = comparePair(probe, candidate);
		if (pair.same && pair.score > duplicateScore) {
			duplicateOfId = candidate.id;
			duplicateScore = pair.score;
		}
	}

	const submittedCategories = normaliseCategories(submission.category, submission.extraCategories);
	const verdict = await verifyEvent({
		title: submission.title,
		description: submission.description,
		category: submittedCategories[0]!,
		categories: submittedCategories,
		startsAt: startsAt.toISOString(),
		endsAt: endsAt?.toISOString() ?? null,
		venueName: submission.venueName,
		municipality: submission.municipality,
		organizerName: submission.organizerName,
		sourceUrl: submission.sourceUrl,
		candidates: candidates.map((c) => ({
			id: c.id,
			title: c.title,
			startsAt: c.startsAt.toISOString(),
			venueName: c.venueName
		}))
	});

	const venueSlug = slugify(submission.venueName);
	const [venue] = await database
		.insert(venues)
		.values({
			name: submission.venueName,
			slug: venueSlug,
			municipality: submission.municipality,
			geocodeStatus: 'pending'
		})
		/*
		 * A venue is shared by every event held there, imported ones included, and this runs before
		 * the verdict — so whatever it writes, a declined or `shady` submission has written too.
		 * It used to overwrite the municipality (or the name), which let anybody relabel Stord
		 * kulturhus on every card, OG image and filter with a single rejected submission. Now it
		 * only fills a municipality nobody has recorded, and never touches the name.
		 */
		.onConflictDoUpdate({
			target: venues.slug,
			set: { municipality: sql`coalesce(${venues.municipality}, excluded.municipality)` }
		})
		.returning({ id: venues.id });

	let organizerId: number | undefined;
	if (submission.organizerName) {
		const [organizer] = await database
			.insert(organizers)
			.values({ name: submission.organizerName, slug: slugify(submission.organizerName) })
			// Never renames a shared row: `slugify` folds case and punctuation, so "STORD KULTURHUS!!"
			// would otherwise relabel the organiser on every event it already runs. The no-op update
			// is only there so `returning` hands back the existing id.
			.onConflictDoUpdate({ target: organizers.slug, set: { name: sql`${organizers.name}` } })
			.returning({ id: organizers.id });
		organizerId = organizer?.id;
	}

	/*
	 * The decision, made here and now. Nothing waits for a person.
	 *
	 * `review` used to mean a queue, and a queue with nobody in it is just a slower rejection that
	 * nobody is told about. Every submission now leaves with one of four answers, and the reader is
	 * told which — because "no" for spam, "no" because we already have it, and "no" because the
	 * date is unreadable are three different messages and only one of them deserves an apology.
	 *
	 * A rejected submission is still stored. Deleting it would mean the same spam can be
	 * resubmitted forever with nothing to compare against.
	 */
	const duplicateCheck = verdict.checks.find((check) => check.check === 'duplicate');
	const plausibility = verdict.checks.find((check) => check.check === 'plausibility');

	const outcome: 'approved' | 'duplicate' | 'shady' | 'declined' =
		duplicateOfId !== null || duplicateCheck?.verdict === 'fail'
			? 'duplicate'
			: plausibility?.verdict === 'fail'
				? /*
					 * Only plausibility earns `shady`.
					 *
					 * It is the check that asks whether this is spam or nonsense, and it is the only
					 * outcome we do not apologise for. Letting any failed check land here would call
					 * somebody a spammer for mistyping a postcode.
					 */
					('shady' as const)
				: verdict.recommendation === 'publish'
					? ('approved' as const)
					: ('declined' as const);

	const status = outcome === 'approved' ? ('published' as const) : ('rejected' as const);

	/*
	 * A repeating submission becomes a series plus one row per occurrence inside the horizon.
	 *
	 * The occurrences are ordinary events, so every listing, the day grouping, deduplication and
	 * the iCal feed keep working untouched. The alternative — one row plus expansion at query time
	 * — would mean rewriting every listing query. See docs/decisions/0009-recurring-events.md.
	 */
	const recurrence = toRecurrence(submission);
	let seriesId: number | undefined;
	let occurrences = [{ startsAt, endsAt }];

	/*
	 * A poster that lists its evenings one by one, rather than stating a rule.
	 *
	 * "torsdagar: 27.aug. 24.sept. 29.okt. og 26.nov" is four events. It is not a recurrence —
	 * nothing about four Thursdays scattered across a term follows a pattern `expandRecurrence`
	 * could produce — and taking only the first gave one event on a date that had usually already
	 * passed, which is what was actually happening.
	 *
	 * Each date keeps the same wall-clock time and is resolved in the venue's zone independently,
	 * so a series that crosses the October change stays at 18:00 on both sides of it rather than
	 * drifting to 17:00.
	 */
	if (!recurrence && submission.extraDates.length > 0) {
		const days = [...new Set([submission.date, ...submission.extraDates])].sort();
		occurrences = days.map((day) => ({
			startsAt: zonedWallClockToInstant(day, submission.startTime, submission.timeZone),
			endsAt: submission.endTime
				? zonedWallClockToInstant(day, submission.endTime, submission.timeZone)
				: null
		}));
	}

	if (recurrence) {
		const horizonEnd = localDatePlusWeeks(submission.date, HORIZON_WEEKS);
		const expanded = expandRecurrence({
			recurrence,
			anchorDate: submission.date,
			startTime: submission.startTime,
			endTime: submission.endTime ?? null,
			timeZone: submission.timeZone,
			from: submission.date,
			to: horizonEnd
		});

		// A rule that matches nothing is a rule the person got wrong, not an empty series to store.
		if (expanded.length === 0) {
			return {
				status: 'rejected' as const,
				/*
				 * `declined`, not `shady`. Nobody was trying anything — they picked a weekday the
				 * first date does not fall on, and the fix is one field away. Saying so is the whole
				 * value of having four outcomes instead of "no".
				 */
				outcome: 'declined' as const,
				revisedFrom: null,
				eventId: null,
				sourceUrl: submission.sourceUrl ?? null,
				duplicateOf: null,
				contributed: [],
				posterWanted: false,
				recommendation: 'review' as const,
				summary: 'Gjentakinga traff ingen datoar. Sjekk vekedag og første dato, og prøv igjen.',
				checks: verdict.checks
			};
		}

		const [series] = await database
			.insert(eventSeries)
			.values({
				freq: recurrence.freq,
				interval: recurrence.interval,
				weekdays: recurrence.weekdays,
				nth: recurrence.nth,
				anchorDate: submission.date,
				until: recurrence.until,
				startTime: submission.startTime,
				endTime: submission.endTime ?? null,
				timezone: submission.timeZone,
				materialisedThrough: horizonEnd
			})
			.returning({ id: eventSeries.id });
		seriesId = series?.id;
		occurrences = expanded.map((o) => ({ startsAt: o.startsAt, endsAt: o.endsAt }));
	}

	/*
	 * A revision replaces the row it revises; it does not add another.
	 *
	 * Without this, each attempt at getting a submission past the checks leaves a near-identical
	 * draft behind — and the second attempt is flagged as a duplicate of the first, which is
	 * exactly the loop `/ko` exists to break. Ownership is checked before anything is touched: a
	 * revision only applies to a row this browser sent in, and only while it is unpublished.
	 */
	let revising: number | null = null;
	if (submission.revisionOf && submission.clientId) {
		const [owned] = await database
			.select({ id: events.id, seriesId: events.seriesId })
			.from(events)
			.where(
				and(
					eq(events.id, Number(submission.revisionOf)),
					eq(events.submitterClientId, submission.clientId),
					/*
					 * Never a published event, and never a contribution.
					 *
					 * Once something is out, editing it through this path would be a way to change
					 * a live listing with nothing but a browser-local id — which is a bearer token,
					 * not a credential. Revision is for getting a rejected submission over the line.
					 * See `revisable` for why a contribution is excluded too.
					 */
					revisable()
				)
			)
			.limit(1);
		if (owned) {
			revising = owned.id;
			// Its old occurrences go with it, or a weekly submission revised to a single date
			// leaves the other twenty-nine sitting there.
			if (owned.seriesId !== null) {
				await database.delete(events).where(eq(events.seriesId, owned.seriesId));
			} else {
				await database.delete(events).where(eq(events.id, owned.id));
			}
		}
	}

	/*
	 * The linked page's picture, checked again now rather than trusted from the form.
	 *
	 * It made a round trip through a browser since `extractFromUrl` approved it, and a value that
	 * has been through a browser is a request. Re-probing costs one HEAD and closes the gap where
	 * somebody posts the form with any URL they like in that field.
	 *
	 * Null on anything that is not a public image, and the submission goes through regardless: a
	 * picture that cannot be verified costs the picture, never the event.
	 */
	const posterUrl =
		submission.posterSourceUrl && (await isPublicImage(submission.posterSourceUrl))
			? submission.posterSourceUrl
			: null;

	const inserted = await database
		.insert(events)
		.values(
			occurrences.map((occurrence) => ({
				title: submission.title,
				description: submission.description,
				category: submittedCategories[0]!,
				categories: submittedCategories,
				startsAt: occurrence.startsAt,
				endsAt: occurrence.endsAt,
				venueId: venue?.id,
				organizerId,
				seriesId,
				sourceUrl: submission.sourceUrl,
				ctaUrl: submission.ctaUrl,
				posterUrl,
				/*
				 * Never ours, and the column says so.
				 *
				 * This is somebody else's picture on somebody else's server, hotlinked exactly as
				 * an imported poster is. `posterRightsVerified` false keeps it off our OG images,
				 * which is the one place we would be republishing it rather than pointing at it.
				 * An attached photograph overwrites both of these after approval, because that one
				 * is ours to show.
				 */
				posterRightsVerified: false,
				status,
				submissionMethod: submission.method,
				submissionOutcome: outcome,
				submitterClientId: submission.clientId ?? null,
				/*
				 * Point at what it duplicates, using the column consolidation already uses.
				 *
				 * That makes the submission behave exactly like an imported duplicate: hidden from
				 * every listing, and named on the canonical event's page as another report of the
				 * same thing. It is not thrown away, and it is not shown twice.
				 */
				duplicateOfId: outcome === 'duplicate' ? duplicateOfId : null,
				verificationNotes: verdict.summary
			}))
		)
		.returning({ id: events.id });
	const created = inserted[0];

	if (created) {
		// Store every check, including the ones that passed. The README promises the reasoning is
		// auditable; a verdict with no record of why is the black box we said we would not build.
		await database.insert(verifications).values(
			verdict.checks.map((check) => ({
				eventId: created.id,
				check: check.check,
				verdict: check.verdict,
				confidence: check.confidence,
				reasoning: check.reasoning,
				model: check.model,
				deterministic: check.deterministic,
				...costOf(verdict, check.check)
			}))
		);
	}

	/*
	 * The event we think this duplicates, resolved for the panel.
	 *
	 * Sent back with the verdict so the reader can see the thing we already had rather than being
	 * told, flatly, that theirs was a copy of something unnamed.
	 */
	let duplicateOf: {
		title: string;
		path: string;
		startsAt: Date;
		venueName: string | null;
		venueTimeZone: string | null;
	} | null = null;
	if (outcome === 'duplicate' && duplicateOfId !== null) {
		const [existing] = await database
			.select({
				id: events.id,
				title: events.title,
				startsAt: events.startsAt,
				venueName: venues.name,
				venueTimeZone: venues.timezone
			})
			.from(events)
			.leftJoin(venues, eq(events.venueId, venues.id))
			.where(eq(events.id, duplicateOfId))
			.limit(1);
		if (existing) {
			duplicateOf = {
				title: existing.title,
				path: eventPath(existing.id, existing.title),
				startsAt: existing.startsAt,
				venueName: existing.venueName,
				venueTimeZone: existing.venueTimeZone
			};
		}
	}

	return {
		status,
		outcome,
		/** The submission this replaced, when it was a revision. Null for a first attempt. */
		revisedFrom: revising,
		eventId: created?.id ?? null,
		/* Echoed back so the verdict can link it: the sender needs to see the URL we judged. */
		sourceUrl: submission.sourceUrl ?? null,
		duplicateOf,
		/* Nothing was improved on this path — a new listing was created, or nothing was. */
		contributed: [],
		/* An approved submission keeps its own picture; every other outcome keeps none. */
		posterWanted: outcome === 'approved',
		recommendation: verdict.recommendation,
		summary: recurrence
			? `${verdict.summary} Lagra som ${describeRecurrence(recurrence)} — ${inserted.length} datoar dei neste ${HORIZON_WEEKS} vekene.`
			: verdict.summary,
		checks: verdict.checks
	};
});
