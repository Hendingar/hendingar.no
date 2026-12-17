import { expect, test } from '@playwright/test';

/**
 * A poster that is already broken when the page hydrates falls back to the generated tile.
 *
 * This is the bug that put blank frames on the live front page: imported posters hotlinked from a
 * Facebook CDN carry a signature that expires, the CDN then answers 403 almost instantly, and the
 * image failed before any script had run. Svelte would replay that `error` event through an inline
 * handler — which the CSP forbids — so the tile never learned and stayed a broken image for good.
 *
 * The gap is made certain here: the app's scripts are held until every poster in view has failed.
 */
test('a poster that failed before hydration is replaced, not left broken', async ({ page }) => {
	await page.route('**/seed-poster*.svg', (route) => route.fulfill({ status: 403, body: '' }));

	let release: () => void = () => undefined;
	const failed = new Promise<void>((resolve) => (release = resolve));
	await page.route('**/_app/immutable/**/*.js', async (route) => {
		await failed;
		await route.continue();
	});

	await page.goto('/hendingar', { waitUntil: 'domcontentloaded' });
	const brokenNow = () =>
		page.evaluate(
			() =>
				[...document.querySelectorAll<HTMLImageElement>('img.vt-morph--poster')].filter(
					(img) => img.complete && img.naturalWidth === 0
				).length
		);
	// The seed carries posters on the first day, so at least one is in view and has failed.
	await expect.poll(brokenNow).toBeGreaterThan(0);

	release();
	await expect.poll(brokenNow, { message: 'no tile is left showing a broken image' }).toBe(0);
});
