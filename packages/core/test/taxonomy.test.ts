import { describe, expect, it } from 'vitest';
import {
	CATEGORY_LABELS,
	CATEGORY_SLUGS,
	MAX_EVENT_CATEGORIES,
	categoryLabel,
	eventCategories,
	normaliseCategories
} from '../src/taxonomy.ts';

describe('taxonomy', () => {
	it('has a label for every slug', () => {
		for (const slug of CATEGORY_SLUGS) {
			expect(categoryLabel(slug)).toBeTruthy();
		}
	});

	it('has no labels for slugs that do not exist', () => {
		expect(Object.keys(CATEGORY_LABELS).sort()).toEqual([...CATEGORY_SLUGS].sort());
	});

	it('has unique slugs', () => {
		expect(new Set(CATEGORY_SLUGS).size).toBe(CATEGORY_SLUGS.length);
	});

	it('normalises categories: primary first, deduplicated, capped, without anna beside specific slugs', () => {
		expect(normaliseCategories('musikk', ['kyrkjeliv', 'musikk', 'anna'])).toEqual([
			'musikk',
			'kyrkjeliv'
		]);
		expect(normaliseCategories('anna', ['musikk', 'festival'])).toEqual(['musikk', 'festival']);
		expect(normaliseCategories('anna', ['anna'])).toEqual(['anna']);
		expect(normaliseCategories('musikk', ['teater', 'dans', 'festival', 'show'])).toHaveLength(
			MAX_EVENT_CATEGORIES
		);
	});

	it('falls back to [category] when a legacy row has an empty categories array', () => {
		expect(eventCategories('kyrkjeliv', [])).toEqual(['kyrkjeliv']);
		expect(eventCategories('kyrkjeliv', null)).toEqual(['kyrkjeliv']);
		expect(eventCategories('kyrkjeliv', ['kyrkjeliv', 'musikk'])).toEqual(['kyrkjeliv', 'musikk']);
	});
});
