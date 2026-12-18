import { describe, expect, it } from 'vitest';
import { OgImageCache } from './og-cache.ts';

describe('OgImageCache', () => {
	it('caches rendered values and only invokes onMiss when rendering', async () => {
		let clock = 1_000;
		const cache = new OgImageCache<string>(2, 10_000, () => clock);
		let renders = 0;
		let misses = 0;

		const first = await cache.getOrRender('a', async () => `v${++renders}`, {
			onMiss: () => void misses++
		});
		const second = await cache.getOrRender('a', async () => `v${++renders}`, {
			onMiss: () => void misses++
		});

		expect(first).toBe('v1');
		expect(second).toBe('v1');
		expect(renders).toBe(1);
		expect(misses).toBe(1);

		// Once expired, it re-renders and counts a miss again.
		clock += 10_001;
		const third = await cache.getOrRender('a', async () => `v${++renders}`, {
			onMiss: () => void misses++
		});
		expect(third).toBe('v2');
		expect(renders).toBe(2);
		expect(misses).toBe(2);
	});

	it('deduplicates concurrent requests for the same key', async () => {
		const cache = new OgImageCache<string>(10, 60_000);
		let release: () => void = () => {};
		const gate = new Promise<void>((resolve) => (release = resolve));
		let renders = 0;
		let misses = 0;

		const p1 = cache.getOrRender(
			'same',
			async () => {
				renders += 1;
				await gate;
				return 'png';
			},
			{ onMiss: () => void misses++ }
		);
		const p2 = cache.getOrRender(
			'same',
			async () => {
				renders += 1;
				return 'other';
			},
			{ onMiss: () => void misses++ }
		);

		release();
		expect(await Promise.all([p1, p2])).toEqual(['png', 'png']);
		expect(renders).toBe(1);
		expect(misses).toBe(1);
	});

	it('evicts the least-recently-used entry past maxEntries', async () => {
		const cache = new OgImageCache<string>(2, 60_000);
		let renders = 0;

		await cache.getOrRender('a', async () => `r${++renders}`);
		await cache.getOrRender('b', async () => `r${++renders}`);
		// Touch 'a' so 'b' becomes the oldest.
		await cache.getOrRender('a', async () => `r${++renders}`);
		await cache.getOrRender('c', async () => `r${++renders}`);

		expect(await cache.getOrRender('a', async () => `r${++renders}`)).toBe('r1');
		expect(await cache.getOrRender('b', async () => `r${++renders}`)).toBe('r4');
	});

	it('does not cache failures or poison subsequent callers', async () => {
		const cache = new OgImageCache<string>(2, 60_000);
		await expect(
			cache.getOrRender('bad', async () => {
				throw new Error('boom');
			})
		).rejects.toThrow('boom');

		expect(await cache.getOrRender('bad', async () => 'recovered')).toBe('recovered');
	});
});
