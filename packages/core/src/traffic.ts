/**
 * Counting visits without counting visitors.
 *
 * `/statistikk` shows patrons how the site is used: how it grows, when people come, from where, and
 * whether they come back. Every number behind it is a count in a bucket. There is no identifier, no
 * IP, no user agent, no URL a reader typed, and — the property the design rests on — **no
 * combination of facets**: each visit adds one to "came from search" and, separately, one to "on a
 * phone", and the database never learns that those two were the same visit. A row per day per
 * facet value cannot be joined back into a person, because it was never a person.
 *
 * Everything stored is chosen from the closed lists below. A free-text field on a public page is an
 * invitation to referrer spam, and a referrer URL is personal data in its own right (it can carry a
 * search query or somebody's profile link). So the browser sends only the referring HOSTNAME, the
 * server matches it to one of six kinds, and the host is thrown away.
 *
 * "Returning" is the one facet that needs memory, and the memory is the reader's: the browser keeps
 * the DATE of its own last visit in localStorage and reports only how long ago that was, as one of
 * four buckets. Opting out on /meg, or sending Global Privacy Control, stops all of it.
 */

/** Where a visit came from, as a kind of place — never the address itself. */
export const REFERRER_KINDS = [
	'direct',
	'search',
	'social',
	'assistant',
	'source',
	'other'
] as const;
export type ReferrerKind = (typeof REFERRER_KINDS)[number];

/** How long since this browser's previous visit. `first` is a browser we have not seen. */
export const RETURN_BUCKETS = ['first', 'day', 'week', 'month', 'older'] as const;
export type ReturnBucket = (typeof RETURN_BUCKETS)[number];

/** Roughly where, from the browser's time zone setting — not from an IP address. */
export const REGIONS = ['norway', 'europe', 'elsewhere'] as const;
export type Region = (typeof REGIONS)[number];

/** By viewport width, which is what decides the layout anyway. */
export const DEVICES = ['phone', 'tablet', 'desktop'] as const;
export type Device = (typeof DEVICES)[number];

export const FACETS = ['referrer', 'return', 'region', 'device'] as const;
export type Facet = (typeof FACETS)[number];

/** One new visit, as the browser describes it. Each field is stored on its own row. */
export type VisitFacets = {
	referrer: ReferrerKind;
	return: ReturnBucket;
	region: Region;
	device: Device;
};

/*
 * Hosts are matched by suffix, so `www.google.no`, `l.facebook.com` and `m.facebook.com` all land
 * where they should. Lists, not a pattern, so adding one is a line a reviewer can read.
 */
const SEARCH = [
	'google.',
	'bing.com',
	'duckduckgo.com',
	'kagi.com',
	'ecosia.org',
	'yahoo.',
	'startpage.com',
	'qwant.com',
	'search.brave.com'
];
const SOCIAL = [
	'facebook.com',
	'fb.com',
	'instagram.com',
	'messenger.com',
	't.co',
	'x.com',
	'twitter.com',
	'linkedin.com',
	'lnkd.in',
	'snapchat.com',
	'tiktok.com',
	'reddit.com',
	'threads.net',
	'bsky.app',
	'youtube.com',
	'pinterest.com'
];
const ASSISTANT = [
	'chatgpt.com',
	'chat.openai.com',
	'claude.ai',
	'perplexity.ai',
	'gemini.google.com',
	'copilot.microsoft.com',
	'mistral.ai',
	'you.com'
];
function matches(host: string, list: readonly string[]): boolean {
	return list.some((entry) =>
		entry.endsWith('.')
			? host.startsWith(entry) || host.includes(`.${entry}`)
			: host === entry || host.endsWith(`.${entry}`)
	);
}

/**
 * The hostname a visit arrived from, or null for none. Runs in the browser: the full referrer URL
 * can carry a search query or a profile path, and only the host ever leaves the page.
 */
export function referrerHost(referrer: string): string | null {
	if (!referrer) return null;
	try {
		return new URL(referrer).hostname.toLowerCase().replace(/^www\./, '') || null;
	} catch {
		return null;
	}
}

/**
 * The kind of place a visit came from. Runs on the server, where `sourceHosts` — the hosts of the
 * calendars we import from, read from `sources` — is known; the host itself is then discarded.
 *
 * A reader arriving from a calendar we credit is the attribution working in the other direction,
 * which is worth its own number. Our own host counts as direct: a new tab opened from one of our
 * pages is not an arrival from anywhere.
 */
export function classifyReferrer(
	host: string | null,
	ownHost: string,
	sourceHosts: readonly string[]
): ReferrerKind {
	if (!host) return 'direct';
	const h = host.toLowerCase().replace(/^www\./, '');
	if (h === ownHost.replace(/^www\./, '')) return 'direct';
	if (matches(h, ASSISTANT)) return 'assistant';
	if (matches(h, SEARCH)) return 'search';
	if (matches(h, SOCIAL)) return 'social';
	if (sourceHosts.some((s) => h === s || h.endsWith(`.${s}`))) return 'source';
	return 'other';
}

/** Days between two `YYYY-MM-DD` dates, `later - earlier`. */
function daysBetween(earlier: string, later: string): number {
	return Math.round(
		(Date.parse(`${later}T00:00:00Z`) - Date.parse(`${earlier}T00:00:00Z`)) / 86_400_000
	);
}

/**
 * How long since the last visit, from the date this browser kept. Anything unreadable counts as a
 * first visit rather than a guess.
 */
export function returnBucket(lastVisit: string | null, today: string): ReturnBucket {
	if (!lastVisit || !/^\d{4}-\d{2}-\d{2}$/.test(lastVisit)) return 'first';
	const days = daysBetween(lastVisit, today);
	if (!Number.isFinite(days) || days < 0) return 'first';
	if (days <= 1) return 'day';
	if (days <= 7) return 'week';
	if (days <= 31) return 'month';
	return 'older';
}

export function regionOf(timeZone: string | undefined): Region {
	if (timeZone === 'Europe/Oslo' || timeZone === 'Arctic/Longyearbyen') return 'norway';
	if (timeZone?.startsWith('Europe/')) return 'europe';
	return 'elsewhere';
}

/** The same breakpoints the layout uses: 34rem and 60rem at a 16px root. */
export function deviceOf(viewportWidth: number): Device {
	if (viewportWidth < 544) return 'phone';
	if (viewportWidth < 960) return 'tablet';
	return 'desktop';
}
