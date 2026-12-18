import { todayIn } from '@hendingar/core/datetime';
import { deviceOf, referrerHost, regionOf, returnBucket } from '@hendingar/core/traffic';
import { isAutomatedBrowser, shouldTrack } from './analytics.ts';
import { readStorage, writeStorage } from './client-id.ts';
import { recordTraffic } from './traffic.remote';

/**
 * Whether this browser is counted on /statistikk, and the counting itself.
 *
 * Counted by default, as an anonymous audience measurement: aggregate counts only, first-party, no
 * identifier, nothing shared — see packages/core/src/traffic.ts. Anyone can switch it off on /meg,
 * and a browser sending Global Privacy Control is never counted at all.
 *
 * Kept separate from the d8a tracker in analytics.ts on purpose. That one is a third party; this
 * one is ours, its numbers are public, and switching it off must not depend on anybody else.
 */

const OPT_KEY = 'hendingar:tel-meg';
/** The DATE of this browser's previous visit, and nothing else. Read back only as a bucket. */
const LAST_KEY = 'hendingar:sist-innom';
/** Per tab session: is the visit already counted? sessionStorage, gone when the tab closes. */
const SESSION_KEY = 'hendingar:innom-talt';

let off = $state(false);
let loaded = false;

export function loadCounting(): void {
	if (loaded || typeof localStorage === 'undefined') return;
	loaded = true;
	off = readStorage(OPT_KEY) === 'nei';
}

export function countingOff(): boolean {
	return off;
}

export function setCountingOff(value: boolean): void {
	off = value;
	writeStorage(OPT_KEY, value ? 'nei' : 'ja');
	// Switching off also forgets the one date we kept for "returning" — there is no reason left
	// to hold it.
	if (value) {
		try {
			localStorage.removeItem(LAST_KEY);
		} catch {
			// Nothing to forget if storage is refused.
		}
	}
}

type Gate = { webdriver?: boolean; userAgent?: string; globalPrivacyControl?: boolean };

function sessionFlag(): boolean {
	try {
		if (sessionStorage.getItem(SESSION_KEY)) return true;
		sessionStorage.setItem(SESSION_KEY, '1');
		return false;
	} catch {
		// No session storage: count each page as a page view, never as a new visit.
		return true;
	}
}

/**
 * Count the page this browser just rendered. Called once per navigation, from the layout.
 *
 * Quiet on every failure, like the rest of analytics: counting is the least important thing on
 * the page.
 */
export function countPage(hostname: string, nav: Gate = navigator): void {
	loadCounting();
	if (off || nav.globalPrivacyControl === true) return;
	if (!shouldTrack(hostname) || isAutomatedBrowser(nav)) return;

	let visit: Parameters<typeof recordTraffic>[0]['visit'];
	if (!sessionFlag()) {
		const today = todayIn('Europe/Oslo');
		visit = {
			from: referrerHost(document.referrer),
			return: returnBucket(readStorage(LAST_KEY), today),
			region: regionOf(Intl.DateTimeFormat().resolvedOptions().timeZone),
			device: deviceOf(window.innerWidth)
		};
		writeStorage(LAST_KEY, today);
	}
	void recordTraffic({ visit }).catch(() => {});
}
