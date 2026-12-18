import { AREA_SLUGS, areaBySlug, type AreaSlug } from '@hendingar/core/area';
import { CATEGORY_SLUGS, categoryLabel, type CategorySlug } from '@hendingar/core/taxonomy';

/**
 * Per-browser content preferences on /meg: which areas and categories this browser wants hidden
 * from listings.
 *
 * Stored as the *hidden* set (default empty = everything checked/shown), so adding a new category
 * or area to `packages/core` shows it automatically instead of silently hiding it for returning
 * readers.
 *
 * Backward compatible with the earlier `hendingar:jesus = 'av'` key: a browser that set it before
 * checkboxes existed still starts with `kyrkjeliv` unchecked.
 */
export const PREFS_KEY = 'hendingar:skjul';
export const LEGACY_JESUS_KEY = 'hendingar:jesus';
export const STYLE_ID = 'hendingar-hide';

export type ContentPrefs = {
	hiddenAreas: readonly AreaSlug[];
	hiddenCategories: readonly CategorySlug[];
};

function uniqueValid<T extends string>(values: unknown, allowed: readonly T[]): T[] {
	if (!Array.isArray(values)) return [];
	const out: T[] = [];
	for (const v of values) {
		if (typeof v !== 'string') continue;
		const match = allowed.find((a) => a === v);
		if (match && !out.includes(match)) out.push(match);
	}
	return out;
}

/**
 * Parses stored preferences, falling back to `hendingar:jesus = 'av'` when no newer preference
 * record exists yet. Invalid JSON or unknown slugs are ignored rather than throwing.
 */
export function parseContentPrefs(
	rawPrefs: string | null,
	legacyJesus: string | null
): ContentPrefs {
	if (rawPrefs !== null) {
		try {
			const parsed: unknown = JSON.parse(rawPrefs);
			if (parsed && typeof parsed === 'object') {
				const areas = 'areas' in parsed ? parsed.areas : undefined;
				const categories = 'categories' in parsed ? parsed.categories : undefined;
				return {
					hiddenAreas: uniqueValid(areas, AREA_SLUGS),
					hiddenCategories: uniqueValid(categories, CATEGORY_SLUGS)
				};
			}
		} catch {
			// Fall through to legacy/empty.
		}
	}

	return {
		hiddenAreas: [],
		hiddenCategories: legacyJesus === 'av' ? ['kyrkjeliv'] : []
	};
}

export function serializeContentPrefs(prefs: ContentPrefs): string {
	return JSON.stringify({
		areas: [...prefs.hiddenAreas],
		categories: [...prefs.hiddenCategories]
	});
}

/** Checkbox label for a category on /meg. Keeps "(Jesus)" beside Kyrkjeliv so it stays easy to find. */
export function prefCategoryLabel(slug: CategorySlug): string {
	return slug === 'kyrkjeliv' ? 'Kyrkjeliv (Jesus)' : categoryLabel(slug);
}

/**
 * Builds the stylesheet that hides unchecked areas and categories everywhere an event is drawn
 * (`data-category` / `data-area`), collapses empty grid cells and empty day groups, and stands
 * aside when the page explicitly asked for that category (`data-show-category`), that area
 * (`data-show-area`), or everything (`data-show-all`, e.g. the reader's own hearts).
 *
 * Every slug is validated against the compile-time allowlists before interpolation.
 */
export function buildHideCss(prefs: ContentPrefs): string {
	const cats = uniqueValid(prefs.hiddenCategories, CATEGORY_SLUGS);
	const areas = uniqueValid(prefs.hiddenAreas, AREA_SLUGS);
	if (cats.length === 0 && areas.length === 0) return '';

	const rules: string[] = [];

	for (const c of cats) {
		rules.push(
			`body:not(:has([data-show-category='${c}'])) :is([data-category~='${c}'],li:has(>[data-category~='${c}'])):not([data-show-all] *){display:none!important}`
		);
	}

	for (const a of areas) {
		rules.push(
			`body:not(:has([data-show-area='${a}'])) :is([data-area='${a}'],li:has(>[data-area='${a}'])):not([data-show-all] *){display:none!important}`
		);
	}

	const catHidden = cats.map((c) => `[data-category~='${c}']`);
	const areaHidden = areas.map((a) => `[data-area='${a}']`);
	const allHidden = [...catHidden, ...areaHidden].join(',');
	const showCats = cats.map((c) => `[data-show-category='${c}']`).join(',');
	const showAreas = areas.map((a) => `[data-show-area='${a}']`).join(',');
	const showAny = [...(showCats ? [showCats] : []), ...(showAreas ? [showAreas] : [])].join(',');

	// Normal pages (neither a hidden category nor a hidden area was explicitly requested).
	rules.push(
		`body:not(:has(${showAny})) [data-day-group]:not([data-show-all] *):not(:has([data-category]:not(${allHidden}))){display:none!important}`
	);

	// A page asking for a hidden category by name: only hidden areas can still empty a day.
	if (showCats && areaHidden.length > 0) {
		rules.push(
			`body:has(${showCats}):not(:has(${showAreas})) [data-day-group]:not([data-show-all] *):not(:has([data-category]:not(${areaHidden.join(',')}))){display:none!important}`
		);
	}

	// A page asking for a hidden area by name: only hidden categories can still empty a day.
	if (showAreas && catHidden.length > 0) {
		rules.push(
			`body:has(${showAreas}):not(:has(${showCats})) [data-day-group]:not([data-show-all] *):not(:has([data-category]:not(${catHidden.join(',')}))){display:none!important}`
		);
	}

	return rules.join('\n');
}

/**
 * One-line Nynorsk summary for the notice bar under the menu whenever /meg is hiding something.
 * Returns `''` when everything is shown.
 */
export function formatHiddenSummary(prefs: ContentPrefs): string {
	const items: { label: string; proper: boolean }[] = [];

	for (const slug of prefs.hiddenAreas) {
		const area = areaBySlug(slug);
		if (area) items.push({ label: area.label, proper: true });
	}
	for (const slug of prefs.hiddenCategories) {
		items.push({ label: categoryLabel(slug), proper: false });
	}

	if (items.length === 0) return '';

	const formatted = items.map((item, i) =>
		i === 0 || item.proper ? item.label : item.label.toLowerCase()
	);

	if (formatted.length === 1) return `${formatted[0]} er skjult`;
	if (formatted.length === 2) return `${formatted[0]} og ${formatted[1]} er skjult`;
	if (formatted.length === 3)
		return `${formatted[0]}, ${formatted[1]} og ${formatted[2]} er skjult`;

	const rest = formatted.length - 3;
	return `${formatted[0]}, ${formatted[1]}, ${formatted[2]} og ${rest} til er skjult`;
}
