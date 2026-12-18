/**
 * The event taxonomy — defined here and NOWHERE ELSE.
 *
 * The Postgres enum in schema.ts and the Zod enum in validation.ts are both derived from
 * CATEGORY_SLUGS. Adding a category means adding it here; TypeScript then *forces* you to add a
 * label, because CATEGORY_LABELS is an exhaustive Record. There is no list to forget to update
 * (see CLAUDE.md rule 1).
 *
 * Labels are Norwegian (nynorsk) — that is what our sources and our pilot region use.
 */
export const CATEGORY_SLUGS = [
	'musikk',
	'teater',
	'utstilling',
	'sport',
	'friluftsliv',
	'mote',
	'kyrkjeliv',
	'festival',
	'litteratur',
	'stand-up',
	'show',
	'kino',
	'mat-og-drikke',
	'dans',
	'marknad',
	'konferanse',
	'kurs',
	'hobby',
	'sosialt',
	'anna'
] as const;

export type CategorySlug = (typeof CATEGORY_SLUGS)[number];

/** Exhaustive by construction: a missing entry is a compile error, not a runtime surprise. */
export const CATEGORY_LABELS: Record<CategorySlug, string> = {
	musikk: 'Musikk',
	teater: 'Teater',
	utstilling: 'Utstilling',
	sport: 'Sport',
	friluftsliv: 'Friluftsliv',
	mote: 'Møte',
	kyrkjeliv: 'Kyrkjeliv',
	festival: 'Festival',
	litteratur: 'Litteratur',
	'stand-up': 'Stand-up',
	show: 'Show',
	kino: 'Kino',
	'mat-og-drikke': 'Mat og drikke',
	dans: 'Dans',
	marknad: 'Marknad/shopping',
	konferanse: 'Konferanse',
	kurs: 'Kurs',
	hobby: 'Hobby og spel',
	sosialt: 'Sosialt',
	anna: 'Anna'
};

export function categoryLabel(slug: CategorySlug): string {
	return CATEGORY_LABELS[slug];
}

export const CATEGORIES: ReadonlyArray<{ slug: CategorySlug; label: string }> = CATEGORY_SLUGS.map(
	(slug) => ({ slug, label: CATEGORY_LABELS[slug] })
);

/**
 * Cap per event so a card, an event page and a submission form stay focused on what the event
 * actually is rather than turning into a tag cloud.
 */
export const MAX_EVENT_CATEGORIES = 3;

/**
 * Deduplicate and cap an event's categories, keeping the primary first.
 *
 * `anna` means "no specific category stated", never an extra tag alongside a real one — so
 * `('musikk', ['anna'])` and `('anna', ['musikk'])` both resolve to `['musikk']`, and `['anna']`
 * survives only when nothing more specific was given.
 */
export function normaliseCategories(
	primary: CategorySlug,
	extra?: readonly CategorySlug[] | null
): CategorySlug[] {
	const unique: CategorySlug[] = [];
	for (const slug of [primary, ...(extra ?? [])]) {
		if (!unique.includes(slug)) unique.push(slug);
	}
	const specific = unique.filter((slug) => slug !== 'anna');
	return (specific.length > 0 ? specific : (['anna'] as const)).slice(0, MAX_EVENT_CATEGORIES);
}

/**
 * The effective categories of a stored row.
 *
 * `events.categories` was added additively with `DEFAULT '{}'` (ADR 0010), so rows written before
 * the column existed — or by the previous revision during rollout — carry an empty array alongside
 * their `category`. Falling back to `[category]` here means no reader ever sees an event with zero
 * categories.
 */
export function eventCategories(
	category: CategorySlug,
	categories?: readonly CategorySlug[] | null
): CategorySlug[] {
	if (!categories || categories.length === 0) return [category];
	return normaliseCategories(category, categories);
}
