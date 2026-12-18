/**
 * Bounded in-memory LRU + TTL cache with in-flight deduplication for rendered OG cards.
 *
 * `satori` + `@resvg/resvg-wasm` rasterisation runs on a 0.25 vCPU / 512 MiB container with no CDN
 * in front of it. Without a process cache, repeated requests for the same card (or a burst of
 * scrapers when a link is shared in a Facebook group) rasterise the same PNG over and over.
 *
 * Pure and clock-injected so eviction, expiry, deduplication and the `onMiss` rate-limit hook are
 * unit-tested without touching fonts, WASM or the database.
 */
export class OgImageCache<T = Uint8Array<ArrayBuffer>> {
	readonly #entries = new Map<string, { value: T; expiresAt: number }>();
	readonly #inFlight = new Map<string, Promise<T>>();

	constructor(
		readonly maxEntries = 100,
		readonly ttlMs = 15 * 60_000,
		private readonly now: () => number = Date.now
	) {}

	/**
	 * Return a fresh cached value, share an in-flight render, or render once.
	 *
	 * `onMiss` runs only when a brand-new render is about to start — never for a cached hit and
	 * never for a concurrent caller piggybacking on work already in flight. That lets the route
	 * enforce a rate limit on CPU work while serving cached cards freely.
	 */
	async getOrRender(
		key: string,
		render: () => Promise<T>,
		options?: { onMiss?: () => void }
	): Promise<T> {
		const now = this.now();
		const hit = this.#entries.get(key);
		if (hit) {
			if (hit.expiresAt > now) {
				// Refresh LRU order.
				this.#entries.delete(key);
				this.#entries.set(key, hit);
				return hit.value;
			}
			this.#entries.delete(key);
		}

		const pending = this.#inFlight.get(key);
		if (pending) return pending;

		options?.onMiss?.();

		const work = render()
			.then((value) => {
				this.#entries.delete(key);
				this.#entries.set(key, { value, expiresAt: this.now() + this.ttlMs });
				while (this.#entries.size > this.maxEntries) {
					const oldest = this.#entries.keys().next().value;
					if (oldest === undefined) break;
					this.#entries.delete(oldest);
				}
				return value;
			})
			.finally(() => {
				this.#inFlight.delete(key);
			});

		this.#inFlight.set(key, work);
		return work;
	}
}
