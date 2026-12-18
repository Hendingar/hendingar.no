import {
	DUPLICATE_TITLE_THRESHOLD,
	normaliseTitle,
	titleSimilarity,
	tokenOverlap,
	venueSimilarity
} from './similarity.ts';
import { normaliseCategories, type CategorySlug } from './taxonomy.ts';
import { resolveVenueName } from './venue-aliases.ts';

/**
 * Deciding which events are the same event.
 *
 * Pure, so the rule can be tested against real pairs without a database — and so two runs over the
 * same rows always produce the same grouping, which matters because the canonical row is what a
 * reader gets a URL to.
 */

export type Candidate = {
	id: number;
	sourceId: number | null;
	/**
	 * The `sources.slug` this row came from, or null for a human submission.
	 *
	 * Carried alongside `sourceId` rather than instead of it, because the two answer different
	 * questions. The id answers "is this the same calendar?", which is the rule that makes the
	 * whole thing safe and needs nothing but identity. The slug answers "what does this calendar
	 * mean by the word 'Storsalen'?" — a question about a named, stable source, which a serial id
	 * that differs between the local and the production database cannot be asked. See
	 * `venue-aliases.ts`.
	 */
	sourceSlug: string | null;
	title: string;
	startsAt: Date;
	venueName: string | null;
};

/**
 * How far apart two listings of the same event may start.
 *
 * The duplicates actually observed share an instant exactly, but sources disagree about whether a
 * concert starts when the doors open or when the music does. An hour absorbs that; a day would
 * merge the Tuesday and Wednesday showings of the same play, which are different events people buy
 * different tickets for.
 */
export const DUPLICATE_WINDOW_MS = 60 * 60 * 1000;

/**
 * How alike two venue names must be for a *generic* title to be believed.
 *
 * Measured, and it does not separate cleanly on its own:
 *
 *   Stord kulturhus / Stord Kulturhus     1.00   same place, different case
 *   Bremnes kyrkje  / Moster kyrkje       0.57   different churches
 *   Stord Kulturhus / Storsalen           0.33   SAME event — building versus room
 *
 * A building and one of its rooms score lower than two different churches, so no threshold both
 * refuses the churches and allows the room. Which is why the venue is not consulted for every
 * pair — see `TITLE_DISTINCTIVE_TOKENS`.
 *
 * The number is unchanged, and it is still the right number; what changed is the two inputs, both
 * of which were lying to it.
 *
 * - The third row is no longer a string comparison at all. `Storsalen` resolves to
 *   `Stord kulturhus` before it is scored, because a room name is knowledge and not spelling —
 *   see `venue-aliases.ts`. Fifty events sat behind that one row.
 * - The second row is scored by `venueSimilarity` rather than `titleSimilarity`. Edit distance
 *   rewarded the shared word "kyrkje", and had already pushed `Nysæter kyrkje` / `Moster kyrkje`
 *   to 0.60 — over this line by a hundredth, merging three groups of services in two parishes.
 *   On token overlap those pairs score 0.33.
 *
 * So the threshold now sits between 1.00 and 0.33 rather than between 1.00 and 0.60, which is the
 * gap it was always meant to have.
 */
export const VENUE_MISMATCH_THRESHOLD = 0.6;

/**
 * A title of at least this many words is treated as evidence in itself.
 *
 * "Grand Kyiv Ballet: Swan Lake" names one event in the world. "Gudstjeneste" names something two
 * churches in the same parish both hold at 11:00 on the same Sunday — identical titles, different
 * events, and no title rule can tell them apart. So a distinctive title is believed on its own,
 * and a generic one has to be corroborated by the venue.
 *
 * This is deliberately asymmetric about which mistake it makes. A false merge hides a real event
 * from someone looking for it; a missed merge shows the same concert twice. The second is a worse
 * page and the first is a worse product, so where the rule is unsure it declines to merge.
 */
export const TITLE_DISTINCTIVE_TOKENS = 4;

export type PairVerdict =
	{ same: true; score: number } | { same: false; reason: string; score: number };

export function comparePair(a: Candidate, b: Candidate): PairVerdict {
	/*
	 * A source never duplicates itself.
	 *
	 * This is the rule that makes the whole thing safe, and it is not an optimisation. Public
	 * swimming runs four times a day under one title from one source: those rows score a perfect
	 * 1.0 against each other and are four different sessions. No title-based rule can tell them
	 * apart, so the only correct move is never to ask.
	 */
	if (a.sourceId !== null && a.sourceId === b.sourceId) {
		return { same: false, reason: 'same source', score: 0 };
	}

	const apart = Math.abs(a.startsAt.getTime() - b.startsAt.getTime());
	if (apart > DUPLICATE_WINDOW_MS) {
		return { same: false, reason: 'too far apart in time', score: 0 };
	}

	const score = titleSimilarity(a.title, b.title);
	if (score < DUPLICATE_TITLE_THRESHOLD) {
		if (sameSlot(a, b)) return { same: true, score };
		return { same: false, reason: 'titles too different', score };
	}

	const distinctive =
		normaliseTitle(a.title).split(' ').filter(Boolean).length >= TITLE_DISTINCTIVE_TOKENS;

	if (!distinctive && a.venueName && b.venueName) {
		/*
		 * Resolve first, then score.
		 *
		 * A source that owns a building writes the room; everybody else writes the building. That
		 * is knowledge about places, not a spelling difference, so it is looked up rather than
		 * guessed at — and looked up per source, because `Storsalen` is the main hall of Stord
		 * kulturhus in one calendar and of Bømlo Kulturhus in another. An unlisted name resolves to
		 * itself and goes through the same comparison it always did.
		 */
		const venueA = resolveVenueName(a.sourceSlug, a.venueName);
		const venueB = resolveVenueName(b.sourceSlug, b.venueName);
		const venueScore = venueSimilarity(venueA, venueB);
		if (venueScore < VENUE_MISMATCH_THRESHOLD) {
			return { same: false, reason: 'different venues', score };
		}
	}

	return { same: true, score };
}

/**
 * How much of the shorter title must appear in the longer for a same-slot pair to be one event.
 *
 * Measured on the Falturiltu week, where three calendars list one festival and title each act
 * their own way, all at the same minute in the same building:
 *
 *   SYMRE                     / SYMRE (18+)                                            1.00
 *   Finn Erix                 / Finn Erix's jubileumsbasar                             1.00
 *   Kammeriltu - Sunnhordland kammerorkester (18+)
 *                             / Sunnhordland kammerorkester med Tor Arve Røssland …    0.67
 *   Bokbar med Djønne, Eikemo, Haugland & Lillegraven (18+)
 *                             / Mållagskveld med Leander Djønne, Marit Eikemo, …       0.80
 *
 * Every one of those scored under DUPLICATE_TITLE_THRESHOLD on title alone and was published
 * twice. Two different shows in one building at one minute — Storsalen and Småsalen both starting
 * at 19:00 — share no names, and score 0.
 */
export const SAME_SLOT_OVERLAP = 0.6;

/**
 * The same minute, the same building, and one title naming the other.
 *
 * A second route to "same", for titles too unlike to be believed on their own. It asks for more
 * than the title rule does everywhere else: the exact instant rather than the hour's window, and a
 * venue on *both* sides that resolves to the same place — so it never applies to a human
 * submission with no venue, and never across two churches. Within that, the question is only
 * whether the titles share their names, which is what a festival programme and a venue's own
 * listing of the same act reliably do and two different acts reliably do not.
 */
function sameSlot(a: Candidate, b: Candidate): boolean {
	if (a.startsAt.getTime() !== b.startsAt.getTime()) return false;
	if (!a.venueName || !b.venueName) return false;
	const venueA = resolveVenueName(a.sourceSlug, a.venueName);
	const venueB = resolveVenueName(b.sourceSlug, b.venueName);
	if (venueSimilarity(venueA, venueB) < VENUE_MISMATCH_THRESHOLD) return false;
	return tokenOverlap(a.title, b.title) >= SAME_SLOT_OVERLAP;
}

export type Group = { canonicalId: number; duplicateIds: number[] };

/**
 * Group candidates into events, and pick each group's canonical row.
 *
 * Union-find over the pairs that matched, so A–B and B–C put all three together even when A and C
 * would not have matched each other directly — a tourism board's English title and a venue's
 * Norwegian one often only meet through the newspaper's version in between.
 *
 * The canonical is the lowest id in the group. Not "the most trusted source" or "the fullest row",
 * both of which sound better and change when a source is edited: an id never moves, so a reader's
 * bookmark keeps working and a rerun cannot quietly hand the URL to a different row.
 */
export function groupDuplicates(candidates: readonly Candidate[]): Group[] {
	const parent = new Map<number, number>();
	for (const c of candidates) parent.set(c.id, c.id);

	const find = (id: number): number => {
		let root = id;
		while (parent.get(root) !== root) root = parent.get(root)!;
		// Path compression, so a long chain does not make later lookups quadratic.
		let walk = id;
		while (parent.get(walk) !== root) {
			const next = parent.get(walk)!;
			parent.set(walk, root);
			walk = next;
		}
		return root;
	};

	const union = (x: number, y: number) => {
		const rx = find(x);
		const ry = find(y);
		if (rx === ry) return;
		// Always point the higher id at the lower, so the root is the group's lowest id by
		// construction rather than by a later scan.
		if (rx < ry) parent.set(ry, rx);
		else parent.set(rx, ry);
	};

	/*
	 * Sorted by start, so the inner loop can stop as soon as it passes the window instead of
	 * comparing every row against every other. With a few hundred events a day that is the
	 * difference between instant and noticeable.
	 */
	const sorted = [...candidates].sort(
		(x, y) => x.startsAt.getTime() - y.startsAt.getTime() || x.id - y.id
	);

	for (let i = 0; i < sorted.length; i += 1) {
		for (let j = i + 1; j < sorted.length; j += 1) {
			const a = sorted[i]!;
			const b = sorted[j]!;
			if (b.startsAt.getTime() - a.startsAt.getTime() > DUPLICATE_WINDOW_MS) break;
			if (comparePair(a, b).same) union(a.id, b.id);
		}
	}

	const groups = new Map<number, number[]>();
	for (const c of candidates) {
		const root = find(c.id);
		const members = groups.get(root) ?? [];
		members.push(c.id);
		groups.set(root, members);
	}

	return [...groups.entries()]
		.filter(([, members]) => members.length > 1)
		.map(([canonicalId, members]) => ({
			canonicalId,
			duplicateIds: members.filter((id) => id !== canonicalId).sort((x, y) => x - y)
		}))
		.sort((x, y) => x.canonicalId - y.canonicalId);
}

/**
 * The category a group's canonical row should carry, when its own is the fallback.
 *
 * The canonical is the lowest id, which is whichever source happened to report first — and that
 * can be the one that knows least. aktivitetforalle mirrors Bømlo's films from eBillett with no
 * tag at all, so "Harila – Nådeløse fjell" was `anna` while Bømlo kino, reporting the same
 * screening, said `kino`. `anna` is "we were not told", not a claim, so a duplicate that *was*
 * told fills it in.
 *
 * Only when every duplicate that knows agrees. Two sources saying `musikk` and `festival` are a
 * disagreement, and picking one would be inventing the answer — the row stays `anna`.
 *
 * Returns null when nothing should change.
 */
export function filledCategory(
	canonical: CategorySlug,
	duplicates: readonly CategorySlug[]
): CategorySlug | null {
	if (canonical !== 'anna') return null;
	const known = new Set(duplicates.filter((c) => c !== 'anna'));
	if (known.size !== 1) return null;
	const [only] = known;
	return only ?? null;
}

/**
 * What an importer should store when the source has just said "I don't know".
 *
 * Without this the fill above would undo itself every night: the mirror's importer maps the same
 * untagged row to `anna` again, writes it over the filled-in value, and consolidation puts it back
 * — a row that flips twice a run and an `updated` count that is never true. A fallback never
 * replaces a category somebody stated.
 */
export function keepKnownCategory(existing: CategorySlug, incoming: CategorySlug): CategorySlug {
	return incoming === 'anna' && existing !== 'anna' ? existing : incoming;
}

/**
 * Every specific category a duplicate group collectively knows about its canonical row.
 *
 * When two calendars report the same evening under different categories — a church service calendar
 * saying `kyrkjeliv` and a culture house saying `musikk`, or one saying `stand-up` and the other
 * `show` — both facts are true, and keeping both makes the event reachable under either filter and
 * hideable under either `/meg` preference. `anna` drops out whenever any source stated something
 * specific.
 *
 * Returns null when the canonical row's stored `categories` array already holds the exact result.
 */
export function mergedCategories(
	canonicalCategory: CategorySlug,
	canonicalStored: readonly CategorySlug[],
	duplicates: ReadonlyArray<readonly CategorySlug[]>
): CategorySlug[] | null {
	const seed = canonicalStored.length > 0 ? canonicalStored : [canonicalCategory];
	const merged = normaliseCategories(canonicalCategory, [...seed, ...duplicates.flat()]);
	if (
		merged.length === canonicalStored.length &&
		merged.every((slug, index) => slug === canonicalStored[index])
	) {
		return null;
	}
	return merged;
}

/**
 * Preserve stated categories when an untagged source re-imports `anna`.
 *
 * Same invariant as `keepKnownCategory`, extended to the full list so consolidation's multi-source
 * categories are not wiped nightly by an untagged canonical importer.
 */
export function keepKnownCategories(
	existing: readonly CategorySlug[],
	incoming: readonly CategorySlug[]
): CategorySlug[] {
	const normExisting =
		existing.length > 0
			? normaliseCategories(existing[0]!, existing)
			: (['anna'] as CategorySlug[]);
	const normIncoming =
		incoming.length > 0
			? normaliseCategories(incoming[0]!, incoming)
			: (['anna'] as CategorySlug[]);
	return normIncoming.length === 1 &&
		normIncoming[0] === 'anna' &&
		!(normExisting.length === 1 && normExisting[0] === 'anna')
		? normExisting
		: normIncoming;
}
