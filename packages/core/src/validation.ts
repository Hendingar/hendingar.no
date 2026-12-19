import { z } from 'zod';
import { isCalendarDate, isIsoWeek } from './datetime.ts';
import { CATEGORY_SLUGS, MAX_EVENT_CATEGORIES } from './taxonomy.ts';
import { VERIFICATION_VERDICTS } from './verification.ts';
import { RECURRENCE_FREQUENCIES, WEEKDAYS } from './recurrence.ts';
import { searchTermSchema } from './search.ts';
import { AREA_SLUGS } from './area.ts';

/**
 * The largest id an `events` row can have: `serial` is a 32-bit integer.
 *
 * Anything above it cannot name a row, and passed on to Postgres it fails as "out of range for
 * type integer" — a 500 for what is really just an id that does not exist.
 */
export const MAX_EVENT_ID = 2_147_483_647;

/** An event id as it arrives from a client. */
export const eventIdSchema = z.number().int().positive().max(MAX_EVENT_ID);

/**
 * The browser's own opaque id: what lets one browser find its submissions and hearts again.
 *
 * One definition because every path that reads it — `/ko`, the appeal, the photo upload, hearts —
 * must accept exactly what the form stored. The form's copy had no floor, so it could store an id
 * that every one of those paths then refused, and the sender could never find it again.
 *
 * A UUID is 36 characters; the fallback in client-id.ts is shorter, so the floor is below both.
 */
export const clientIdSchema = z
	.string()
	.trim()
	.min(8)
	.max(64)
	.regex(/^[A-Za-z0-9-]+$/, 'client id must be opaque');

/**
 * Validation lives here so ONE schema serves every boundary: remote-function arguments, importer
 * output, and database writes. A second definition of "what an event is" is how the app and the
 * importers quietly disagree.
 */

export const categorySchema = z.enum(CATEGORY_SLUGS);
export const categoriesSchema = z.array(categorySchema).max(MAX_EVENT_CATEGORIES);

/**
 * A URL we are willing to put behind an anchor.
 *
 * `z.url()` alone is not that. It accepts anything `new URL()` parses, which includes
 * `javascript:alert(1)`, `data:text/html,…` and `vbscript:` — so a field a stranger fills in and a
 * page later renders as `<a href={…}>` is a stored cross-site-scripting hole, waiting for the first
 * template that links it. `sourceUrl` and `ctaUrl` are both exactly that shape.
 *
 * Restricted to http and https, which is every URL either field can honestly hold: the point of
 * them is a page a reader can open to check the event.
 */
const httpUrl = z
	.url()
	.max(2000)
	.refine(
		(value) => {
			/*
			 * `new URL()` in a try, because zod 4 does not stop at the first failed check.
			 *
			 * `.url()` failing does NOT skip this refinement — every check in the chain still runs.
			 * So an empty string, or anything else unparseable, reaches here and `new URL()` throws
			 * a TypeError out of `safeParse`, which is not a validation failure but a crash. The
			 * empty string is not hypothetical: the form schema unions this with `z.literal('')`,
			 * so every submission without a source URL took that path.
			 */
			try {
				return /^https?:$/i.test(new URL(value).protocol);
			} catch {
				return false;
			}
		},
		{ message: 'må vere ei http- eller https-adresse' }
	);

/**
 * An ISO 8601 timestamp that keeps its offset. Importers must not flatten this to UTC.
 *
 * Exported so an importer that has to *repair* a source's timestamps can check its own output
 * against the rule rather than against a copy of the regex. `importers/bakhagen` reads a site that
 * writes `T18:00+02:00` for a timed activity and `T23:59:59+02:00` for a whole-day one; it fills
 * in the missing seconds and then asserts the result here, which is the only way that fix stays
 * tied to what the schema actually demands (CLAUDE.md rule 1).
 */
export const isoWithOffset = z
	.string()
	.regex(
		/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(\.\d+)?(Z|[+-]\d{2}:\d{2})$/,
		'must be ISO 8601 with an explicit offset'
	);

/** What a human submits. Deliberately small — anyone can add an event, no account needed. */
export const eventSubmissionSchema = z
	.object({
		title: z.string().trim().min(3).max(200),
		description: z.string().trim().max(5000).optional(),
		category: categorySchema,
		categories: categoriesSchema.optional(),
		startsAt: isoWithOffset,
		endsAt: isoWithOffset.optional(),
		venueName: z.string().trim().min(2).max(200),
		municipality: z.string().trim().max(100).optional(),
		organizerName: z.string().trim().max(200).optional(),
		ctaUrl: httpUrl.optional(),
		sourceUrl: httpUrl.optional()
	})
	.refine((v) => !v.endsAt || Date.parse(v.endsAt) > Date.parse(v.startsAt), {
		message: 'endsAt must be after startsAt',
		path: ['endsAt']
	});

export type EventSubmission = z.infer<typeof eventSubmissionSchema>;

/**
 * The normalised shape every importer must produce, whatever the source looks like. An importer
 * whose output fails this schema fails loudly at import time instead of writing rubbish.
 */
export const importedEventSchema = eventSubmissionSchema.safeExtend({
	externalId: z.string().min(1),
	/* Hotlinked into an `<img src>`, so it gets the same scheme restriction as the anchors. */
	posterUrl: httpUrl.optional(),
	posterRightsVerified: z.boolean().default(false)
});

export type ImportedEvent = z.infer<typeof importedEventSchema>;

/** Query args for the public listing. */
export const eventQuerySchema = z.object({
	from: isoWithOffset.optional(),
	to: isoWithOffset.optional(),
	category: categorySchema.optional(),
	/**
	 * A source slug, so a reader can ask for one calendar's events.
	 *
	 * Not validated against a list of known slugs: sources are rows, not a compile-time set, and a
	 * slug that matches nothing must return an empty list rather than an error — the same treatment
	 * a hand-edited `?kategori=` gets. The shape is constrained to what a slug can be so this
	 * cannot become a way to smuggle anything into the query.
	 */
	source: z
		.string()
		.trim()
		.max(100)
		.regex(/^[a-z0-9-]+$/, 'must be a source slug')
		.optional(),
	municipality: z.string().trim().max(100).optional(),
	/** One half of the area, `?kommune=` on the listing — see `area.ts`. Fitjar is under Stord. */
	area: z.enum(AREA_SLUGS).optional(),
	/**
	 * Free text: title, description, venue and organiser, all four at once.
	 *
	 * Every word must appear somewhere in the row, but not in the same field — see
	 * `searchTokens`. Normalised by the shared schema so the URL, the listing and the suggestion
	 * query cannot disagree about what "  jazz   stord " means.
	 */
	q: searchTermSchema.optional(),
	/**
	 * One venue, by name.
	 *
	 * By name rather than by id because that is what the URL should carry — `?stad=Stord+kyrkje`
	 * is legible and survives a re-import that renumbers rows, and venue names are what the
	 * suggestions offer. Matched exactly, so it is a filter rather than a second search.
	 */
	venue: z.string().trim().max(200).optional(),
	limit: z.number().int().min(1).max(100).default(50),
	/**
	 * How many rows to skip, for paging a long listing.
	 *
	 * Offset rather than a cursor, deliberately. The listing is ordered by
	 * `greatest(starts_at, now())` so that an event already under way sorts under today rather than
	 * under the day it began — a computed key, which a cursor would have to reproduce exactly in
	 * two places to stay correct. An offset re-reads a slightly different window if the data shifts
	 * between requests, and for a calendar that changes once a day that is a far smaller problem
	 * than a cursor quietly disagreeing with the sort.
	 */
	offset: z.number().int().min(0).max(5000).default(0)
});

export type EventQuery = z.infer<typeof eventQuerySchema>;

/**
 * A calendar month, `YYYY-MM`. What `/kalender` is addressed by.
 *
 * Here rather than in the app because it is a wire type: the month view sends it, two queries
 * receive it, and the route reads the same shape out of the query string. A second copy of the
 * pattern in `app/` is how the URL and the query start disagreeing about what a month looks like.
 */
export const calendarMonthSchema = z
	.string()
	.regex(/^\d{4}-(0[1-9]|1[0-2])$/, 'must be a month on the form YYYY-MM');

/**
 * One calendar day, `YYYY-MM-DD` — and a day that exists.
 *
 * The shape is not enough: `2026-02-31` matches every date regex ever written, and a query that
 * accepts it returns an empty day rather than the 404 a nonsense URL deserves.
 */
export const calendarDateSchema = z
	.string()
	.refine(isCalendarDate, 'must be a real calendar date on the form YYYY-MM-DD');

/**
 * One ISO week, `YYYY-Www` — what `/kalender?veke=` is addressed by.
 *
 * `isIsoWeek` rather than the regex alone, for the reason `calendarDateSchema` refuses
 * `2026-02-31`: `2025-W53` matches the shape and there is no such week. A query that accepts it
 * silently answers with the first week of 2026 — somebody else's week, rendered as though it were
 * the one asked for.
 */
export const calendarWeekSchema = z
	.string()
	.refine(isIsoWeek, 'must be a real ISO week on the form YYYY-Www');

/**
 * Which of the two weekend pages is asking — `/denne-helga` or `/neste-helg`.
 *
 * A named weekend rather than a date, deliberately. `2026-09-18` would be a third way to address
 * days that `/kalender/<dato>` already addresses, and it would let anyone ask for an arbitrary
 * three-day window through a page that promises a weekend. These two names are facts about today,
 * which is exactly what makes each of them a page rather than a filter.
 *
 * Defaulted, so the query keeps answering the question it answered before this pair existed.
 */
export const weekendSchema = z.enum(['denne', 'neste']).default('denne');

export type WeekendChoice = z.infer<typeof weekendSchema>;

/**
 * A run of consecutive months, `{ from, to }` inclusive — what the stacked calendar asks for.
 *
 * The bound is the point. A remote query is a public endpoint, and the calendar reads two columns
 * for every event in its window: `{ from: '1900-01', to: '2100-12' }` is a full table scan anyone
 * could ask for. Eighteen months is comfortably more than the page ever stacks and far less than
 * the table holds.
 */
const monthOrdinal = (key: string) => Number(key.slice(0, 4)) * 12 + Number(key.slice(5, 7));

export const calendarSpanSchema = z
	.object({ from: calendarMonthSchema, to: calendarMonthSchema })
	.refine((v) => v.to >= v.from, { message: 'to must not be before from', path: ['to'] })
	.refine((v) => monthOrdinal(v.to) - monthOrdinal(v.from) <= 17, {
		message: 'span must be 18 months or fewer',
		path: ['to']
	});

/**
 * What the vision model is asked to return when reading a poster.
 *
 * Deliberately permissive where a poster is: every field except the title is nullable, because a
 * poster that omits the end time or the organiser is normal, and a model that invents one is worse
 * than a blank field a human fills in. `confidence` and `unreadable` exist so the UI can show what
 * the extraction is unsure about instead of presenting guesses as facts.
 */
/**
 * A repetition stated on the image instead of a date.
 *
 * This exists because leaving it out caused hallucination rather than only losing information:
 * with nowhere to record "every Thursday", the model wrote a concrete date — and chose the wrong
 * weekday. Measured in services/verifier/evals/cases/komle-vertshuset.
 */
export const extractedRecurrenceSchema = z.object({
	freq: z.enum(RECURRENCE_FREQUENCIES),
	interval: z.number().int().min(1).max(52).default(1),
	weekdays: z.array(z.literal(WEEKDAYS)).default([]),
	nth: z.number().int().min(-1).max(5).nullable().default(null),
	until: z
		.string()
		.regex(/^\d{4}-\d{2}-\d{2}$/, 'must be YYYY-MM-DD')
		.nullable()
		.default(null)
});

export type ExtractedRecurrence = z.infer<typeof extractedRecurrenceSchema>;

/**
 * A rectangle in an image, in fractions of it, with x/y at the top left.
 *
 * Named rather than written inline because two answers carry one now: a poster read returns it
 * beside the fields it found, and the crop endpoint returns it on its own for an image nobody read.
 * Fractions, not pixels — the browser downscales before sending, so the model never sees the size
 * the box will be applied at.
 */
export const thumbnailCropSchema = z.object({
	x: z.number(),
	y: z.number(),
	width: z.number(),
	height: z.number()
});

export type ThumbnailCrop = z.infer<typeof thumbnailCropSchema>;

export const extractedEventSchema = z.object({
	title: z.string().nullable(),
	description: z.string().nullable(),
	category: categorySchema.nullable(),
	/** Every category clearly stated on the poster or page, primary first (optional). */
	categories: z.array(categorySchema).default([]),
	/** Local date at the venue, YYYY-MM-DD. Not an instant — a poster has no timezone. */
	date: z
		.string()
		.regex(/^\d{4}-\d{2}-\d{2}$/, 'must be YYYY-MM-DD')
		.nullable(),
	/** Local wall-clock time, HH:MM. */
	startTime: z
		.string()
		.regex(/^\d{2}:\d{2}$/, 'must be HH:MM')
		.nullable(),
	endTime: z
		.string()
		.regex(/^\d{2}:\d{2}$/, 'must be HH:MM')
		.nullable(),
	/** Set instead of `date` when the image states a repetition. */
	recurrence: extractedRecurrenceSchema.nullable().default(null),
	venueName: z.string().nullable(),
	municipality: z.string().nullable(),
	organizerName: z.string().nullable(),
	ticketUrl: z.string().nullable(),
	/** 0–100, the model's own confidence that this is a real event poster it read correctly. */
	confidence: z.number().int().min(0).max(100),
	/** Fields the model could not read, so the form can highlight them for the human. */
	unreadable: z.array(z.string()),
	/**
	 * Every date the image listed, when it named them one by one instead of stating a rule.
	 *
	 * A poster reading "torsdagar: 27.aug. 24.sept. 29.okt. og 26.nov" is four evenings, not a
	 * repetition — nothing about that pattern follows a rule `recurrence` can express, and picking
	 * the first produced one event that had usually already happened.
	 */
	dates: z.array(z.string().regex(/^\d{4}-\d{2}-\d{2}$/)).default([]),
	/** One sentence for the person, in Nynorsk, about what was read and what was not. */
	note: z.string(),
	/**
	 * Where the interesting part of the poster is, as fractions of the image.
	 *
	 * Used to crop a card thumbnail in the browser. Nullable and never trusted blindly: the client
	 * checks the box is sane before applying it, because a bad crop is worse than none. See
	 * `app/src/lib/poster.ts`.
	 */
	thumbnail: thumbnailCropSchema.nullable().optional()
});

export type ExtractedEvent = z.infer<typeof extractedEventSchema>;

/** What the crop endpoint answers with: a box, or an admission that it could not tell. */
export const cropSuggestionSchema = z.object({
	thumbnail: thumbnailCropSchema.nullable().default(null),
	/** One sentence for the log, in Nynorsk. Never shown to anybody. */
	note: z.string().default('')
});

export type CropSuggestion = z.infer<typeof cropSuggestionSchema>;

/**
 * What the writer and the fact-checker agreed to offer a sender — usually nothing.
 *
 * `description` is null whenever the fact-checker did not approve the draft, which is a normal
 * outcome rather than a failure: the service holds back any text carrying a claim the submission
 * does not contain (ADR 0017). The other two fields survive that and are worth showing on their
 * own — `removed` is what was struck and why, `missing` is what the sender could add themselves.
 *
 * Validated at the boundary like every other verifier response: the service speaks snake_case, we
 * speak camelCase, and a field the schema does not name is silently dropped by Zod.
 */
/**
 * One turn from the writer, as `/improve/stream` reports it.
 *
 * A turn is a *report*, never an offer. The draft in it may be one the fact-checker goes on to
 * strike, or one the number rule refuses after the checker waved it through — which is why nothing
 * that reads this may put it in front of an accept button. The only acceptable text is the one in
 * `improveSuggestionSchema`, which is what survived every rule (ADR 0017).
 */
/**
 * One field of a draft, the moment the reader finished writing it.
 *
 * A report and never a value to use: it exists to be read while the rest of the answer is still
 * arriving. The typed, validated `ExtractedEvent` at the end is the only thing that may reach a
 * form, and only a person pressing a button puts it there.
 */
export const extractedFieldSchema = z.object({
	name: z.string().min(1),
	value: z.string().default('')
});

export type ExtractedField = z.infer<typeof extractedFieldSchema>;

export const improveDraftSchema = z.object({
	description: z.string().default(''),
	missing: z.array(z.string()).default([])
});

export type ImproveDraft = z.infer<typeof improveDraftSchema>;

/** One turn from the fact-checker: whether the draft stands, and what it could not trace. */
export const improveReviewSchema = z.object({
	approved: z.boolean().default(false),
	problems: z.array(z.string()).default([])
});

export type ImproveReview = z.infer<typeof improveReviewSchema>;

export const improveSuggestionSchema = z.object({
	description: z.string().min(1).nullable().default(null),
	removed: z.array(z.string()).default([]),
	missing: z.array(z.string()).default([]),
	/** One sentence in Nynorsk, written to the sender. Shown whether or not there is a draft. */
	note: z.string().default(''),
	rounds: z.number().int().min(0).default(0)
});

export type ImproveSuggestion = z.infer<typeof improveSuggestionSchema>;

/**
 * The kurator's picks for a weekend, as the service reports them.
 *
 * `picks` is routinely shorter than asked for and sometimes empty — a selection nobody could stand
 * behind is an honest answer (ADR 0018), and `considered` is the denominator that lets a page say
 * so rather than imply a judgement nobody made. There is no score here on purpose: `rank` is the
 * order the kurator gave and nothing is ordered by anything measured.
 */
export const curatorPickSchema = z.object({
	eventId: z.number().int().positive(),
	rank: z.number().int().min(1),
	/** One sentence in Nynorsk. An opinion, stated as one, that a reader can disagree with. */
	reason: z.string().min(1)
});

export type CuratorPick = z.infer<typeof curatorPickSchema>;

export const curatorSelectionSchema = z.object({
	picks: z.array(curatorPickSchema).default([]),
	considered: z.number().int().min(0).default(0),
	note: z.string().default(''),
	/** Which model made the call, stored so a change in taste is traceable to a change in model. */
	model: z.string().nullable().default(null)
});

export type CuratorSelection = z.infer<typeof curatorSelectionSchema>;

/**
 * What somebody asked the pile on `/haugen`.
 *
 * The same search term the listing takes, so the two boxes cannot disagree about what a query is
 * — trimmed, whitespace collapsed, capped at 80 characters.
 */
export const askPileSchema = z.object({ q: searchTermSchema });

/**
 * How well one event answers a question put to the pile: the probability, 0 to 1, that it is what
 * was asked for. Jev's answer when the verifier gave one; 1 or 0 from text matching when not.
 */
export const pileScoreSchema = z.object({
	eventId: z.number().int().positive(),
	score: z.number().min(0).max(1)
});

/** The verifier's answer for a whole pile, one score per event sent. Ordering is the app's. */
export const pileRankingSchema = z.object({
	scores: z.array(pileScoreSchema),
	model: z.string().nullable().default(null),
	/** How long the model took, all requests in parallel. Shown on the page, not logged. */
	elapsedMs: z.number().int().min(0).default(0),
	requests: z.number().int().min(0).default(0),
	inputTokens: z.number().int().min(0).default(0),
	/** One question exactly as sent, pretty-printed, so the page can show the structured query. */
	example: z.string().nullable().default(null)
});

/**
 * The same answer as the verifier writes it — Python's snake_case — read into ours.
 *
 * Beside the schema it produces, so the field mapping is one definition rather than a cast in the
 * client. `services/verifier/src/verifier/models.py` (`HaugenRanking`) is the other end.
 */
export const pileRankingWireSchema = z
	.object({
		scores: z.array(z.object({ event_id: z.number(), score: z.number() })),
		model: z.string().nullable().optional(),
		elapsed_ms: z.number().optional(),
		requests: z.number().optional(),
		input_tokens: z.number().optional(),
		example: z.record(z.string(), z.unknown()).nullable().optional()
	})
	.transform((wire) =>
		pileRankingSchema.parse({
			scores: wire.scores.map((s) => ({ eventId: s.event_id, score: s.score })),
			model: wire.model ?? null,
			elapsedMs: wire.elapsed_ms,
			requests: wire.requests,
			inputTokens: wire.input_tokens,
			example: wire.example ? JSON.stringify(wire.example, null, 2) : null
		})
	);

/**
 * The most events one comparison may carry: one Jev request (the verifier's chunk of sixty) and one
 * chat call. `COMPARE_MAX_EVENTS` in `services/verifier/src/verifier/models.py` is the other end.
 */
export const COMPARE_MAX_EVENTS = 60;

/** Events from the pile — three, or as many as sixty — to ask Jev and a chat model side by side. */
export const comparePileSchema = z.object({
	q: searchTermSchema,
	ids: z.array(z.number().int().positive()).min(1).max(COMPARE_MAX_EVENTS)
});

const comparisonSideWire = z.object({
	model: z.string(),
	elapsed_ms: z.number(),
	input_tokens: z.number().nullable().optional(),
	output_tokens: z.number().nullable().optional(),
	scores: z.array(
		z.object({ event_id: z.number(), score: z.number(), ja: z.boolean().nullable().optional() })
	),
	error: z.string().nullable().optional()
});

function comparisonSide(wire: z.infer<typeof comparisonSideWire>) {
	return {
		model: wire.model,
		elapsedMs: wire.elapsed_ms,
		inputTokens: wire.input_tokens ?? null,
		outputTokens: wire.output_tokens ?? null,
		scores: wire.scores.map((s) => ({ eventId: s.event_id, score: s.score, ja: s.ja ?? null })),
		error: wire.error ?? null
	};
}

/**
 * Jev and a chat model on the same three events, as the verifier writes it, read into ours.
 * `services/verifier/src/verifier/models.py` (`HaugenComparison`) is the other end.
 */
export const pileComparisonWireSchema = z
	.object({ jev: comparisonSideWire, llm: comparisonSideWire })
	.transform((wire) => ({ jev: comparisonSide(wire.jev), llm: comparisonSide(wire.llm) }));

export type PileComparison = z.output<typeof pileComparisonWireSchema>;
export type PileComparisonSide = PileComparison['jev'];

export type PileScore = z.infer<typeof pileScoreSchema>;
export type PileRanking = z.infer<typeof pileRankingSchema>;

/** The verification pipeline's per-check output. */
export const verificationResultSchema = z.object({
	verdict: z.enum(VERIFICATION_VERDICTS),
	confidence: z.number().int().min(0).max(100),
	/** Stated in Nynorsk — this is shown to people, not just logged. */
	reasoning: z.string().min(1)
});

export type VerificationResult = z.infer<typeof verificationResultSchema>;

/**
 * What the submission form posts.
 *
 * Date and time are separate fields rather than an ISO instant, because that is what a person
 * reads off a poster and what a plain HTML form can send. The instant is derived server-side with
 * the venue's zone (see `zonedWallClockToInstant`), so the form needs no JavaScript to be correct.
 */
export const eventFormSchema = z
	.object({
		title: z.string().trim().min(3).max(200),
		description: z.string().trim().max(5000).optional(),
		category: categorySchema,
		/** Optional extra categories (up to `MAX_EVENT_CATEGORIES - 1`) posted from checkboxes. */
		extraCategories: z
			.array(categorySchema)
			.max(MAX_EVENT_CATEGORIES - 1, 'vel høgst tre kategoriar til saman')
			.optional()
			.default([]),
		date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/, 'dato må vere ÅÅÅÅ-MM-DD'),
		startTime: z.string().regex(/^\d{2}:\d{2}$/, 'klokkeslett må vere TT:MM'),
		endTime: z
			.string()
			.regex(/^\d{2}:\d{2}$/, 'klokkeslett må vere TT:MM')
			.optional()
			.or(z.literal('').transform(() => undefined)),
		venueName: z.string().trim().min(2).max(200),
		municipality: z.string().trim().max(100).optional(),
		organizerName: z.string().trim().max(200).optional(),
		ctaUrl: httpUrl.optional().or(z.literal('').transform(() => undefined)),
		sourceUrl: httpUrl.optional().or(z.literal('').transform(() => undefined)),
		/**
		 * A picture the linked page said was the event's, to hotlink rather than to hold.
		 *
		 * Posted back by the browser after `extractFromUrl` found it, which makes it a request and
		 * not a fact — `submitEvent` re-checks that it is a public image before it becomes an
		 * `<img src>` on anybody's page, the same standing `contributeTo` has.
		 *
		 * Distinct from the photograph somebody attaches, and the difference is the rights: an
		 * attached photo is uploaded, re-hosted and shown as ours because the sender chose to give
		 * it to us. This one stays on the source's server, is recorded `posterRightsVerified:
		 * false`, and is therefore kept out of our OG images like every imported poster.
		 */
		posterSourceUrl: httpUrl.optional().or(z.literal('').transform(() => undefined)),
		/**
		 * Does it repeat, and how.
		 *
		 * A select rather than a checkbox plus a frequency: remote form schemas require every
		 * boolean to be optional (an unchecked box sends nothing), and "nei" as an explicit value
		 * avoids the whole question. `date` remains the FIRST occurrence either way.
		 */
		repeats: z.enum(['nei', ...RECURRENCE_FREQUENCIES]).default('nei'),
		/** ISO weekdays as strings, because that is what checkbox inputs post. */
		repeatWeekdays: z
			.array(z.enum(WEEKDAYS.map(String) as [string, ...string[]]))
			.optional()
			.default([]),
		/** Monthly only: which occurrence of the weekday, or -1 for the last. */
		repeatNth: z
			.enum(['1', '2', '3', '4', '5', '-1'])
			.optional()
			.or(z.literal('').transform(() => undefined)),
		repeatUntil: z
			.string()
			.regex(/^\d{4}-\d{2}-\d{2}$/, 'dato må vere ÅÅÅÅ-MM-DD')
			.optional()
			.or(z.literal('').transform(() => undefined)),
		/**
		 * Extra dates the same event also runs on, beyond `date`.
		 *
		 * For a poster that lists its evenings one by one rather than stating a rule. Each becomes
		 * its own event, sharing everything but the day — which is what four separate Thursdays
		 * across a term actually are.
		 */
		extraDates: z
			.array(z.string().regex(/^\d{4}-\d{2}-\d{2}$/, 'dato må vere ÅÅÅÅ-MM-DD'))
			.max(24, 'for mange datoar')
			.optional()
			.default([]),
		/** Provenance, so /datasamling can report how events actually arrive. */
		method: z.enum(['form', 'photo', 'link']).default('form'),
		/**
		 * The browser sending this, so it can find the submission again in `/ko` and revise it.
		 *
		 * Optional: a submission without one still goes through, it simply cannot be revised later.
		 * Never trusted for anything but "show me my own" — see the column comment in schema.ts.
		 */
		clientId: clientIdSchema.optional().or(z.literal('').transform(() => undefined)),
		/**
		 * Set when this is a revision of a submission that did not pass.
		 *
		 * The row is updated rather than replaced: a new row each time would fill the database with
		 * near-identical drafts, and the second attempt would be flagged as a duplicate of the
		 * first — which is the exact loop `/ko` exists to break.
		 */
		revisionOf: z
			.string()
			.regex(/^\d+$/, 'må vere ein id')
			.refine((id) => Number(id) <= MAX_EVENT_ID, 'må vere ein id')
			.optional()
			.or(z.literal('').transform(() => undefined)),
		/**
		 * Set when the sender has said "this is the same event as the one you already have".
		 *
		 * The id of the published event to improve. It turns the submission from a would-be listing
		 * into a contribution: gaps on that row are filled from these fields, nothing existing is
		 * replaced, and no second event appears anywhere. See `contribution.ts`.
		 *
		 * The id names a row and authorises nothing — `submitEvent` re-checks that it is published,
		 * canonical, and genuinely a plausible match, because a value posted by a browser is a
		 * request and not a fact.
		 */
		contributeTo: z
			.string()
			.regex(/^\d+$/, 'må vere ein id')
			.refine((id) => Number(id) <= MAX_EVENT_ID, 'må vere ein id')
			.optional()
			.or(z.literal('').transform(() => undefined)),
		/**
		 * IANA zone the wall-clock time is in. Defaults to the pilot region.
		 *
		 * Checked, because it arrives from a browser and goes straight into `Intl`: an unknown zone
		 * is a RangeError there, which surfaced as a 500 rather than an issue on the form.
		 */
		timeZone: z.string().max(64).refine(isTimeZone, 'ukjend tidssone').default('Europe/Oslo')
	})
	.refine((v) => !v.endTime || v.endTime > v.startTime, {
		message: 'sluttid må vere etter starttid',
		path: ['endTime']
	})
	/*
	 * A contribution improves one existing event, so it cannot also be a series.
	 *
	 * "Every Thursday" plus "and it is the same event as this one" does not describe anything: the
	 * repetition would have to expand into rows, and a contribution deliberately creates no rows to
	 * expand into. Refused here rather than silently ignored, because dropping the recurrence would
	 * lose whatever the sender meant by it.
	 */
	.refine((v) => !v.contributeTo || (v.repeats === 'nei' && (v.extraDates?.length ?? 0) === 0), {
		message: 'eit bidrag til ei hending som finst kan ikkje gjentakast',
		path: ['repeats']
	})
	/*
	 * A row cannot contribute to itself.
	 *
	 * `?rett=854&bidra=769` is the route out of a declined near-duplicate — the draft is loaded,
	 * consumed, and becomes a contribution to 769 — so both fields set is the normal case, not a
	 * conflict. The same id in both is the one incoherent combination: it would delete the row and
	 * then try to fill its gaps.
	 */
	.refine((v) => !v.contributeTo || v.contributeTo !== v.revisionOf, {
		message: 'ei hending kan ikkje bidra til seg sjølv',
		path: ['contributeTo']
	})
	.refine((v) => v.repeats !== 'weekly' || (v.repeatWeekdays?.length ?? 0) > 0, {
		message: 'vel minst éin vekedag',
		path: ['repeatWeekdays']
	})
	.refine((v) => v.repeats !== 'monthly' || (v.repeatWeekdays?.length ?? 0) > 0, {
		message: 'vel vekedagen det gjeld',
		path: ['repeatWeekdays']
	})
	.refine((v) => !v.repeatUntil || v.repeatUntil >= v.date, {
		message: 'sluttdato må vere etter første dato',
		path: ['repeatUntil']
	});

export type EventForm = z.infer<typeof eventFormSchema>;

function isTimeZone(value: string): boolean {
	try {
		new Intl.DateTimeFormat('en', { timeZone: value });
		return true;
	} catch {
		return false;
	}
}
