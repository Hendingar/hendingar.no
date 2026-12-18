import type { Device, Facet, ReferrerKind, Region, ReturnBucket } from '@hendingar/core/traffic';

/**
 * The words /statistikk puts on each bucket traffic.ts counts. Exhaustive by type, so a new bucket
 * there is a compile error here rather than a raw slug on the page.
 */
export const REFERRER_LABELS: Record<ReferrerKind, string> = {
	direct: 'Direkte eller bokmerke',
	search: 'Søkjemotor',
	social: 'Sosiale medium',
	assistant: 'KI-assistent',
	source: 'Ei av kjeldene våre',
	other: 'Andre nettstader'
};

export const RETURN_LABELS: Record<ReturnBucket, string> = {
	first: 'Første gong',
	day: 'Att same eller dagen etter',
	week: 'Att innan ei veke',
	month: 'Att innan ein månad',
	older: 'Att etter lengre tid'
};

export const REGION_LABELS: Record<Region, string> = {
	norway: 'Noreg',
	europe: 'Resten av Europa',
	elsewhere: 'Resten av verda'
};

export const DEVICE_LABELS: Record<Device, string> = {
	phone: 'Mobil',
	tablet: 'Nettbrett',
	desktop: 'Datamaskin'
};

export const FACET_LABELS: Record<Facet, Record<string, string>> = {
	referrer: REFERRER_LABELS,
	return: RETURN_LABELS,
	region: REGION_LABELS,
	device: DEVICE_LABELS
};

/** Monday first, as a Norwegian calendar is. Index 0 is isodow 1. */
export const WEEKDAYS_SHORT = ['må', 'ty', 'on', 'to', 'fr', 'la', 'su'];
export const WEEKDAYS_LONG = [
	'måndag',
	'tysdag',
	'onsdag',
	'torsdag',
	'fredag',
	'laurdag',
	'sundag'
];

/**
 * Thousands with a space, the Norwegian way. `nb-NO` rather than `nn-NO` because browsers ship no
 * `nn-NO` (CLAUDE.md), and the two agree on digits; this is a count, never a date or a time.
 */
const COUNT = new Intl.NumberFormat('nb-NO');
export function formatCount(value: number): string {
	return COUNT.format(value);
}

/** A share as a whole percentage, with "under 1 %" rather than a misleading 0. */
export function formatShare(part: number, whole: number): string {
	if (whole <= 0) return '–';
	const pct = (part / whole) * 100;
	if (part > 0 && pct < 1) return 'under 1 %';
	return `${Math.round(pct)} %`;
}
