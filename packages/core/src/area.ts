import type { CoveredMunicipality } from './coverage.ts';

/**
 * The two halves of the area a reader can filter to, and which municipalities each one holds.
 *
 * Not the municipalities themselves: Fitjar has too few events of its own to be a useful filter
 * yet, and it is the Stord side of the fjord a reader thinks of, so for now it goes under Stord.
 * When Fitjar has enough on to stand alone it becomes a third entry here, and the chip on every
 * card and the `?kommune=` filter follow without any other change.
 */
export const AREAS = [
	{ slug: 'stord', label: 'Stord', municipalities: ['Stord', 'Fitjar'] },
	{ slug: 'bomlo', label: 'Bømlo', municipalities: ['Bømlo'] }
] as const satisfies readonly {
	slug: string;
	label: string;
	municipalities: readonly CoveredMunicipality[];
}[];

export type Area = (typeof AREAS)[number];
export type AreaSlug = Area['slug'];

/** For `z.enum`, which wants a literal tuple. A test holds it to `AREAS`. */
export const AREA_SLUGS = ['stord', 'bomlo'] as const satisfies readonly AreaSlug[];

/** The area a venue's municipality belongs to, or undefined when it has none we cover. */
export function areaOf(municipality: string | null | undefined): Area | undefined {
	if (!municipality) return undefined;
	return AREAS.find((a) => a.municipalities.some((m) => m === municipality));
}

/** The area for a `?kommune=` value, or undefined for anything else — never an error. */
export function areaBySlug(slug: string | null | undefined): Area | undefined {
	return AREAS.find((a) => a.slug === slug);
}
