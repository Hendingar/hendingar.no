import { describe, expect, it } from 'vitest';
import { AREAS, AREA_SLUGS, areaBySlug, areaOf } from '../src/area.ts';
import { COVERED_MUNICIPALITIES } from '../src/coverage.ts';

describe('areas', () => {
	it('puts Fitjar under Stord for now', () => {
		expect(areaOf('Stord')?.slug).toBe('stord');
		expect(areaOf('Fitjar')?.slug).toBe('stord');
		expect(areaOf('Bømlo')?.slug).toBe('bomlo');
	});

	it('has no area for a venue we cannot place', () => {
		expect(areaOf(null)).toBeUndefined();
		expect(areaOf('Bergen')).toBeUndefined();
	});

	it('covers every covered municipality exactly once', () => {
		const all = AREAS.flatMap((a) => a.municipalities);
		expect([...all].sort()).toEqual([...COVERED_MUNICIPALITIES].sort());
	});

	it('lists every slug for the validator', () => {
		expect([...AREA_SLUGS]).toEqual(AREAS.map((a) => a.slug));
	});

	it('reads a URL value without trusting it', () => {
		expect(areaBySlug('bomlo')?.label).toBe('Bømlo');
		expect(areaBySlug('oslo')).toBeUndefined();
		expect(areaBySlug(null)).toBeUndefined();
	});
});
