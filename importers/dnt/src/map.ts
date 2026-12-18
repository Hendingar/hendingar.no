import { normaliseCategories, type CategorySlug } from '@hendingar/core/taxonomy';
import { plainText } from '@hendingar/core/text';
import { parseTrail, type Trail } from '@hendingar/core/trail';
import { subTypeList, type UpstreamActivity, type UpstreamDetails } from './api.ts';
import { calendarUrl, type DntAssociation } from './associations.ts';
import { slugifyVenue } from '@hendingar/core/slug';

/**
 * Pure mapping: one DNT activity → our shape. No I/O, no clock, no randomness.
 */

/**
 * DNT's activity types → our taxonomy.
 *
 * These five are the whole national vocabulary, read from the calendar's own `typeFacets` rather
 * than from the handful our two turlag happen to use today.
 *
 * `Fellestur` → `friluftsliv` now that outdoor outings have their own shelf rather than borrowing
 * `sport`, and `Dugnad` → `sosialt` as a community trail-work gathering.
 */
const CATEGORY_BY_MAIN_TYPE: Record<string, CategorySlug> = {
	fellestur: 'friluftsliv',
	kurs: 'kurs',
	arrangement: 'anna',
	dugnad: 'sosialt',
	other: 'anna'
};

/**
 * Subtypes that mean something more specific than their parent type.
 *
 * Only the ones where the subtype genuinely disagrees with `mainType` are listed. A `Brekurs`
 * under `Kurs` is already `kurs`, so repeating the whole subtype vocabulary here would add rows
 * that can never change an answer.
 */
const CATEGORY_BY_SUB_TYPE: Record<string, CategorySlug> = {
	// Filed under Arrangement, but it is a members' meeting.
	medlemsmøte: 'mote',
	// Tours that can be filed under Arrangement or Other depending on who entered them.
	fottur: 'friluftsliv',
	skitur: 'friluftsliv',
	topptur: 'friluftsliv',
	sykkeltur: 'friluftsliv',
	padletur: 'friluftsliv',
	klatretur: 'friluftsliv',
	bretur: 'friluftsliv',
	løpetur: 'friluftsliv',
	trugetur: 'friluftsliv',
	skøytetur: 'friluftsliv',
	fiske: 'friluftsliv',
	vannaktivitet: 'friluftsliv',
	'buldring og klatring': 'friluftsliv',
	'kom deg ut-dagen': 'festival'
};

export function mapCategories(
	mainType: string | null | undefined,
	subTypes: string | null | undefined
): CategorySlug[] {
	const hits: CategorySlug[] = [];
	for (const sub of subTypeList(subTypes)) {
		const hit = CATEGORY_BY_SUB_TYPE[sub.toLowerCase()];
		if (hit) hits.push(hit);
	}
	const key = mainType?.trim().toLowerCase();
	const mainHit = key ? CATEGORY_BY_MAIN_TYPE[key] : undefined;
	if (mainHit) hits.push(mainHit);
	return hits.length > 0 ? normaliseCategories(hits[0]!, hits.slice(1)) : ['anna'];
}

export function mapCategory(
	mainType: string | null | undefined,
	subTypes: string | null | undefined
): CategorySlug {
	return mapCategories(mainType, subTypes)[0]!;
}

export type MappedEvent = {
	externalId: string;
	title: string;
	category: CategorySlug;
	categories: CategorySlug[];
	startsAt: Date;
	endsAt: Date | null;
	venueName: string | null;
	venueSlug: string | null;
	description: string | null;
	ctaUrl: string | null;
	posterUrl: string | null;
	posterRightsVerified: boolean;
	sourceUrl: string;
	/** DNT's grade and target groups, which the card draws its mountains from. */
	trail: Trail | null;
	/** DNT says this trip is off. The ingest keeps it out of listings — see ingest.ts. */
	cancelled: boolean;
};

export type MapFailure = { externalId: string; title: string; problem: string };

export function isFailure(v: MappedEvent | MapFailure): v is MapFailure {
	return 'problem' in v;
}

function safeUrl(value: string | null | undefined): string | null {
	if (!value) return null;
	try {
		const u = new URL(value);
		return u.protocol === 'http:' || u.protocol === 'https:' ? u.toString() : null;
	} catch {
		return null;
	}
}

/**
 * The placeholder DNT renders when a trip has no photo of its own.
 *
 * It is a decorative brand pattern, not a picture of anything — importing it would fill the
 * listing with identical tiles that look like content and carry none. Our own generated tile is
 * both more informative and more honest, so a trip without a photo gets no poster at all.
 */
export const PLACEHOLDER_IMAGE = '/images/pattern.svg';

export function posterFor(imageUrl: string | null | undefined): string | null {
	if (!imageUrl || imageUrl.trim() === PLACEHOLDER_IMAGE) return null;
	return safeUrl(imageUrl);
}

export function mapActivity(
	input: UpstreamActivity,
	details: UpstreamDetails | null,
	association: DntAssociation
): MappedEvent | MapFailure {
	const externalId = String(input.id);
	const title = input.pageTitle.trim().replace(/\s+/g, ' ');
	const vm = input.activityViewModel;

	if (!title) return { externalId, title: '', problem: 'empty title' };
	if (!vm) return { externalId, title, problem: 'no activityViewModel' };

	const startsAt = new Date(vm.start);
	if (Number.isNaN(startsAt.getTime())) {
		return { externalId, title, problem: `unparseable start: ${vm.start}` };
	}

	let endsAt: Date | null = null;
	if (vm.end) {
		const parsed = new Date(vm.end);
		// DNT writes end == start when the organiser left the duration blank.
		if (!Number.isNaN(parsed.getTime()) && parsed.getTime() > startsAt.getTime()) endsAt = parsed;
	}

	const venueName = vm.eventLocation?.trim().replace(/\s+/g, ' ') || null;

	const categories = mapCategories(vm.mainType, vm.subTypes);

	return {
		externalId,
		title,
		category: categories[0]!,
		categories,
		startsAt,
		endsAt,
		venueName,
		venueSlug: venueName ? slugifyVenue(venueName) : null,
		description: plainText(details?.description),
		/*
		 * The sign-up page, which is what DNT's own "Mer informasjon og påmelding" button opens.
		 * We never sell or handle a booking ourselves — see the README non-goals.
		 */
		ctaUrl: safeUrl(details?.utUrl),
		posterUrl: posterFor(vm.imageUrl),
		/*
		 * Hotlinked, and recorded as unverified.
		 *
		 * These photos are uploaded by the volunteer who registered the trip, and DNT states
		 * nothing about their licensing anywhere in the API or on the page. An unstated right is
		 * not a granted one — the same reasoning as the `posterRightsCleared` flag in the MEC
		 * importer, where the venues did agree and it is recorded because they did.
		 */
		posterRightsVerified: false,
		/*
		 * The turlag's calendar page, not a page for this one activity.
		 *
		 * DNT does mint a per-activity EPiServer URL, and it is in the API response — but every
		 * one of them returns 500, because the calendar never navigates to them. A card opens a
		 * modal instead, so the address bar never changes and nobody upstream notices the pages
		 * are broken. Linking there would send readers to an error page; linking to the calendar
		 * sends them to where the activity is actually published. The sign-up link in `ctaUrl` is
		 * the per-activity destination DNT itself offers.
		 */
		sourceUrl: calendarUrl(association),
		/*
		 * `level` is on the hit, `targetGroups` on its view model — both were read and dropped
		 * until a trip with no photo needed something better than a pattern. See core's trail.ts.
		 */
		trail: parseTrail(input.level, vm.targetGroups),
		cancelled: vm.isCancelled === true
	};
}
