import { describe, expect, it } from 'vitest';
import {
	buildHideCss,
	formatHiddenSummary,
	parseContentPrefs,
	prefCategoryLabel,
	serializeContentPrefs
} from './content-prefs.ts';

describe('parseContentPrefs', () => {
	it('defaults to nothing hidden', () => {
		expect(parseContentPrefs(null, null)).toEqual({ hiddenAreas: [], hiddenCategories: [] });
	});

	it('migrates legacy hendingar:jesus = av when no newer preference record exists', () => {
		expect(parseContentPrefs(null, 'av')).toEqual({
			hiddenAreas: [],
			hiddenCategories: ['kyrkjeliv']
		});
		expect(parseContentPrefs(null, 'på')).toEqual({ hiddenAreas: [], hiddenCategories: [] });
	});

	it('reads valid JSON and drops unknown or duplicate slugs', () => {
		const raw = JSON.stringify({
			areas: ['bomlo', 'oslo', 'bomlo', 42],
			categories: ['kino', 'kyrkjeliv', 'ukjend', 'kino']
		});
		expect(parseContentPrefs(raw, 'av')).toEqual({
			hiddenAreas: ['bomlo'],
			hiddenCategories: ['kino', 'kyrkjeliv']
		});
	});

	it('respects an explicit empty record even if the legacy key was left behind', () => {
		const raw = serializeContentPrefs({ hiddenAreas: [], hiddenCategories: [] });
		expect(parseContentPrefs(raw, 'av')).toEqual({ hiddenAreas: [], hiddenCategories: [] });
	});

	it('falls back cleanly on corrupt JSON', () => {
		expect(parseContentPrefs('{broken', 'av')).toEqual({
			hiddenAreas: [],
			hiddenCategories: ['kyrkjeliv']
		});
		expect(parseContentPrefs('{broken', null)).toEqual({ hiddenAreas: [], hiddenCategories: [] });
	});
});

describe('buildHideCss', () => {
	it('returns an empty string when everything is shown', () => {
		expect(buildHideCss({ hiddenAreas: [], hiddenCategories: [] })).toBe('');
	});

	it('hides unchecked categories (including space-separated multi-category tiles) and guards explicit category requests and hearts', () => {
		const css = buildHideCss({ hiddenAreas: [], hiddenCategories: ['kyrkjeliv', 'kino'] });
		expect(css).toContain("body:not(:has([data-show-category='kyrkjeliv']))");
		expect(css).toContain("[data-category~='kyrkjeliv']");
		expect(css).toContain("[data-category~='kino']");
		expect(css).toContain(':not([data-show-all] *)');
		expect(css).toContain('[data-day-group]');
	});

	it('hides unchecked areas and handles combined area + category empty-day rules', () => {
		const css = buildHideCss({ hiddenAreas: ['bomlo'], hiddenCategories: ['kyrkjeliv'] });
		expect(css).toContain("body:not(:has([data-show-area='bomlo']))");
		expect(css).toContain("[data-area='bomlo']");
		expect(css).toContain("body:has([data-show-category='kyrkjeliv'])");
		expect(css).toContain("body:has([data-show-area='bomlo'])");
	});
});

describe('formatHiddenSummary', () => {
	it('returns empty string when nothing is hidden', () => {
		expect(formatHiddenSummary({ hiddenAreas: [], hiddenCategories: [] })).toBe('');
	});

	it('formats one, two, three, and four+ hidden items in Nynorsk', () => {
		expect(formatHiddenSummary({ hiddenAreas: [], hiddenCategories: ['kyrkjeliv'] })).toBe(
			'Kyrkjeliv er skjult'
		);
		expect(formatHiddenSummary({ hiddenAreas: ['bomlo'], hiddenCategories: [] })).toBe(
			'Bømlo er skjult'
		);
		expect(formatHiddenSummary({ hiddenAreas: ['bomlo'], hiddenCategories: ['kyrkjeliv'] })).toBe(
			'Bømlo og kyrkjeliv er skjult'
		);
		expect(
			formatHiddenSummary({
				hiddenAreas: ['stord'],
				hiddenCategories: ['musikk', 'kino']
			})
		).toBe('Stord, musikk og kino er skjult');
		expect(
			formatHiddenSummary({
				hiddenAreas: ['stord'],
				hiddenCategories: ['musikk', 'kino', 'sport', 'kurs']
			})
		).toBe('Stord, musikk, kino og 2 til er skjult');
	});
});

describe('prefCategoryLabel', () => {
	it('keeps (Jesus) beside Kyrkjeliv and leaves other categories unchanged', () => {
		expect(prefCategoryLabel('kyrkjeliv')).toBe('Kyrkjeliv (Jesus)');
		expect(prefCategoryLabel('musikk')).toBe('Musikk');
		expect(prefCategoryLabel('kino')).toBe('Kino');
	});
});
