import { expect, test } from '@playwright/test';

/**
 * Pils: `/hendingar?pils=ja` lists evening events with alcohol service, an 18-year limit or a
 * venue on the serveringsløyve list. The switch on /meg is remembered per browser and decides
 * where "Sjå hendingar" goes; the listing itself reads only its URL.
 *
 * The seed gives one event each way, both in the evening so the clock alone cannot decide:
 * Bård Tufte Johansen at 20:00 with `ageFrom: 18` must stay, and "Bokbad med Åsta Nordmark" at
 * 18:00, with no signal at all, must go.
 */

const KEEPS = 'Bård Tufte Johansen';
const DROPS = 'Bokbad med Åsta Nordmark';

test('the Pils list is server-rendered, filtered and kept out of the index', async ({
	request
}) => {
	const all = await (await request.get('/hendingar')).text();
	expect(all).toContain(DROPS);

	const html = await (await request.get('/hendingar?pils=ja')).text();
	expect(html).toContain(KEEPS);
	expect(html).not.toContain(DROPS);
	expect(html).toMatch(/<meta name="robots" content="noindex, follow"/);
});

test('the switch on /meg is remembered and takes Sjå hendingar to the Pils list', async ({
	page
}) => {
	await page.goto('/meg');
	const toggle = page.getByRole('switch', { name: 'Pils' });
	await expect(toggle).toHaveAttribute('aria-checked', 'false');
	// Tap until it answers: right after `goto` the switch may not be hydrated yet, and a tap in
	// that gap is lost (the gap that flaked the hearts and Jesus specs).
	await expect(async () => {
		await toggle.click();
		await expect(toggle).toHaveAttribute('aria-checked', 'true', { timeout: 500 });
	}).toPass();

	await page.getByRole('link', { name: 'Sjå hendingar', exact: true }).click();
	await expect(page).toHaveURL(/\/hendingar\?pils=ja$/);
	await expect(page.getByRole('heading', { level: 1, name: 'Pils' })).toBeVisible();
	await expect(page.locator('article.tile', { hasText: KEEPS })).toBeVisible();
	await expect(page.locator('article.tile', { hasText: DROPS })).toHaveCount(0);

	// "Slå av" removes Pils from the URL and nothing else.
	await page.getByRole('link', { name: 'Slå av', exact: true }).click();
	await expect(page).toHaveURL(/\/hendingar$/);
	await expect(page.locator('article.tile', { hasText: DROPS })).toBeVisible();

	// The choice outlives a reload of /meg.
	await page.goto('/meg');
	await expect(page.getByRole('switch', { name: 'Pils' })).toHaveAttribute('aria-checked', 'true');
	await expect(page.getByRole('link', { name: 'Sjå hendingar', exact: true })).toHaveAttribute(
		'href',
		'/hendingar?pils=ja'
	);
});
