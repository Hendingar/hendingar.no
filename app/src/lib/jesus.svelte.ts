import { readStorage, writeStorage } from './client-id.ts';

/**
 * The Jesus switch: whether this browser wants church events (`kyrkjeliv`) left out.
 *
 * Asked for by a reader. It is a per-browser preference, like hearts, so it lives in localStorage
 * and the server never learns it — which also means the server cannot filter on it. Hiding is
 * therefore done in CSS, keyed on `data-jesus="av"` on <html> and `data-category` on every place
 * an event is drawn (brand.css has the rule). That one attribute reaches every listing at once,
 * including ones that have not been written yet, and an inline script in app.html sets it before
 * first paint so nothing flashes.
 *
 * The event's own page is never hidden: a link someone followed should still open.
 */

const KEY = 'hendingar:jesus';

let off = $state(false);
let loaded = false;

function apply(): void {
	if (typeof document === 'undefined') return;
	if (off) document.documentElement.dataset.jesus = 'av';
	else delete document.documentElement.dataset.jesus;
}

/** Reads localStorage once, on the client. Safe to call from an effect on every page. */
export function loadJesus(): void {
	if (loaded || typeof localStorage === 'undefined') return;
	loaded = true;
	off = readStorage(KEY) === 'av';
	apply();
}

export function jesusOff(): boolean {
	return off;
}

export function setJesusOff(value: boolean): void {
	off = value;
	writeStorage(KEY, value ? 'av' : 'på');
	apply();
}
