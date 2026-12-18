import type { AreaSlug } from '@hendingar/core/area';
import type { CategorySlug } from '@hendingar/core/taxonomy';
import { readStorage, writeStorage } from './client-id.ts';
import {
	LEGACY_JESUS_KEY,
	PREFS_KEY,
	STYLE_ID,
	buildHideCss,
	parseContentPrefs,
	serializeContentPrefs,
	type ContentPrefs
} from './content-prefs.ts';

/**
 * Reactive browser state for /meg's content checkboxes (areas + categories).
 *
 * Lives purely in localStorage so the server never learns what a reader hid. Hiding is applied via
 * a single `<style id="hendingar-hide">` in `<head>` — and an inline script in `app.html` writes
 * the exact same stylesheet before first paint so nothing flashes in and out.
 */

let areas = $state<AreaSlug[]>([]);
let categories = $state<CategorySlug[]>([]);
let loaded = false;

function current(): ContentPrefs {
	return { hiddenAreas: areas, hiddenCategories: categories };
}

function apply(): void {
	if (typeof document === 'undefined') return;
	const prefs = current();
	const css = buildHideCss(prefs);

	let style = document.getElementById(STYLE_ID);
	if (css) {
		if (!style) {
			style = document.createElement('style');
			style.id = STYLE_ID;
			document.head.appendChild(style);
		}
		style.textContent = css;
		document.documentElement.dataset.hasHidden = '1';
	} else {
		style?.remove();
		delete document.documentElement.dataset.hasHidden;
	}

	if (prefs.hiddenCategories.includes('kyrkjeliv')) {
		document.documentElement.dataset.jesus = 'av';
	} else {
		delete document.documentElement.dataset.jesus;
	}
}

function persist(): void {
	const prefs = current();
	writeStorage(PREFS_KEY, serializeContentPrefs(prefs));
	// Mirror the legacy key so anything reading `hendingar:jesus` stays in sync.
	writeStorage(LEGACY_JESUS_KEY, prefs.hiddenCategories.includes('kyrkjeliv') ? 'av' : 'på');
	apply();
}

/** Reads localStorage once, on the client. Safe to call from an effect on every page. */
export function loadContentPrefs(): void {
	if (loaded || typeof localStorage === 'undefined') return;
	loaded = true;
	const parsed = parseContentPrefs(readStorage(PREFS_KEY), readStorage(LEGACY_JESUS_KEY));
	areas = [...parsed.hiddenAreas];
	categories = [...parsed.hiddenCategories];
	apply();
}

export function contentPrefs(): ContentPrefs {
	return current();
}

export function isAreaShown(slug: AreaSlug): boolean {
	return !areas.includes(slug);
}

export function isCategoryShown(slug: CategorySlug): boolean {
	return !categories.includes(slug);
}

export function setAreaShown(slug: AreaSlug, shown: boolean): void {
	areas = shown ? areas.filter((s) => s !== slug) : areas.includes(slug) ? areas : [...areas, slug];
	persist();
}

export function setCategoryShown(slug: CategorySlug, shown: boolean): void {
	categories = shown
		? categories.filter((s) => s !== slug)
		: categories.includes(slug)
			? categories
			: [...categories, slug];
	persist();
}

export function showAllContent(): void {
	areas = [];
	categories = [];
	persist();
}

export function hasHiddenContent(): boolean {
	return areas.length > 0 || categories.length > 0;
}
