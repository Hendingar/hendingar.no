import { expect, test } from '@playwright/test';

/**
 * /statistikk, against the CI seed: real hearts and opens may exist, traffic does not — the suite
 * runs on localhost under Playwright, and both of those gates keep the counter quiet (by design:
 * an end-to-end run must never inflate the numbers it is testing).
 */

test('the page is server-rendered, every section included', async ({ request }) => {
	const html = await (await request.get('/statistikk')).text();
	for (const heading of [
		'Siste 30 dagar',
		'Vekst',
		'Kva folk ser på',
		'Når',
		'Kvar folk kjem frå',
		'Kjem dei att?',
		'Slik tel vi'
	]) {
		expect(html, heading).toContain(heading);
	}
	// The index line is real data, not a placeholder.
	expect(html).toMatch(/hendingar framover frå/);
	expect(html).not.toContain('Lastar');
});

test('an empty counter says so instead of drawing a row of zeros', async ({ page }) => {
	await page.goto('/statistikk');
	// No traffic is ever recorded in CI, so the visits chart has nothing to show — and must say so.
	const visits = page.locator('figure', { hasText: 'Besøk per veke' });
	await expect(visits).toContainText('Ingen tal enno');
	await expect(visits.locator('.weeks__bars')).toHaveCount(0);
});

test('it explains how it counts, and links to the switch that stops it', async ({ page }) => {
	await page.goto('/statistikk');
	const how = page.locator('#slik-tel-vi');
	await expect(how).toContainText('Ingen IP-adresse');
	await expect(how).toContainText('Global Privacy Control');
	await how.getByRole('link', { name: 'Meg' }).click();
	await expect(page).toHaveURL(/\/meg$/);

	const counting = page.getByRole('switch', { name: /tel besøka mine/i });
	await expect(counting).toHaveAttribute('aria-checked', 'true');
	await expect(async () => {
		await counting.click();
		await expect(counting).toHaveAttribute('aria-checked', 'false', { timeout: 500 });
	}).toPass();
	expect(await page.evaluate(() => localStorage.getItem('hendingar:tel-meg'))).toBe('nei');

	// And it survives a reload.
	await page.reload();
	await expect(page.getByRole('switch', { name: /tel besøka mine/i })).toHaveAttribute(
		'aria-checked',
		'false'
	);
});

test('the footer links here from every page', async ({ request }) => {
	const html = await (await request.get('/')).text();
	expect(html).toContain('href="/statistikk"');
});

test('the footer offers the extras with a reason to click', async ({ page }) => {
	await page.goto('/');
	const knask = page.getByRole('navigation', { name: 'Knask' });
	await expect(knask.getByRole('link', { name: 'Statistikk' })).toBeVisible();
	await expect(knask.getByRole('link', { name: 'Bruk med KI' })).toBeVisible();
	await expect(knask).toContainText('hendingar.no/mcp');
});
