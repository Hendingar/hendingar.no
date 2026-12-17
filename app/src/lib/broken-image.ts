import type { Attachment } from 'svelte/attachments';

/**
 * Calls `fail` if this image had already failed to load by the time the component hydrated.
 *
 * `onerror={…}` alone misses that case, and on this site it is the common one. Svelte captures an
 * event that fires before hydration with an inline `onerror="this.__e=event"` attribute and replays
 * it afterwards, but our CSP (`script-src 'self'` plus a nonce, see vite.config.ts) forbids inline
 * handlers, so the browser refuses the capture and the error is simply lost. A poster that answers
 * 403 quickly — a Facebook CDN link whose signature has expired, typically — failed before any
 * script ran, and the tile showed a broken image instead of its generated fallback, for good.
 *
 * So ask the element instead of waiting for an event: a finished image with no pixels is broken.
 * `complete` is false for a lazy image that has not started loading, so this never misfires on a
 * card below the fold; that one will still fire a real `error` event, which `onerror` catches.
 */
export function brokenBeforeHydration(fail: () => void): Attachment<HTMLImageElement> {
	return (img) => {
		if (img.complete && img.naturalWidth === 0 && img.getAttribute('src')) fail();
	};
}
