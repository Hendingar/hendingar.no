import { expect, test } from '@playwright/test';

/**
 * Content checkboxes on /meg: unchecking a category (e.g. `Kyrkjeliv (Jesus)`) or an area
 * (`Stord`, `Bømlo`) hides matching events in every listing, for this browser only.
 *
 * Hermetic without care: the preference is per-context localStorage, and the seed carries one
 * church event ("Songkveld i Stord kyrkje", tomorrow) among the others.
 */

const CHURCH = 'Songkveld i Stord kyrkje';
const churchTile = (page: import('@playwright/test').Page) =>
	page.locator('article.tile', { hasText: CHURCH });

test('unchecking Kyrkjeliv (Jesus) hides church events everywhere, and it sticks', async ({
	page
}) => {
	await page.goto('/hendingar');
	await expect(churchTile(page)).toBeVisible();
	// Only a listing that hides something should say so.
	await expect(page.getByText('Kyrkjeliv er skjult')).toBeHidden();

	await page.locator('nav a[href="/meg"]').click();
	await expect(page).toHaveURL(/\/meg$/);
	await expect(
		page.getByRole('heading', { level: 3, name: 'Brytar, filter eller avkryssing?' })
	).toBeVisible();
	await expect(page.getByRole('checkbox', { name: 'Stord' })).toBeChecked();
	await expect(page.getByRole('checkbox', { name: 'Bømlo' })).toBeChecked();
	await expect(page.getByRole('checkbox', { name: 'Musikk' })).toBeChecked();
	await expect(page.getByRole('checkbox', { name: 'Kino' })).toBeChecked();

	const box = page.getByRole('checkbox', { name: /kyrkjeliv \(jesus\)/i });
	await expect(box).toBeChecked();
	await box.click();
	await expect(box).not.toBeChecked();

	await page.goto('/hendingar');
	await expect(churchTile(page)).toBeHidden();
	// The rest of the list is still there: this hides one category, not the page.
	await expect(page.locator('article.tile').first()).toBeVisible();
	await expect(page.getByText('Kyrkjeliv er skjult')).toBeVisible();

	// Set before first paint, by app.html — not after hydration, which would flash the tile.
	await page.reload({ waitUntil: 'commit' });
	await page.waitForSelector('html[data-jesus="av"]', { state: 'attached' });
	await expect(churchTile(page)).toBeHidden();

	// Checked again: the event returns.
	await page.goto('/meg');
	// Tap until it answers: right after `goto` the page may not be hydrated yet, and a tap in
	// that gap is lost (the same gap that flaked the hearts spec).
	const again = page.getByRole('checkbox', { name: /kyrkjeliv \(jesus\)/i });
	await expect(async () => {
		await again.click();
		await expect(again).toBeChecked({ timeout: 500 });
	}).toPass();
	await page.goto('/hendingar');
	await expect(churchTile(page)).toBeVisible();
});

test('asking for church events by name shows them even with Jesus off', async ({ page }) => {
	await page.addInitScript(() => localStorage.setItem('hendingar:jesus', 'av'));
	await page.goto('/hendingar?kategori=kyrkjeliv');
	await expect(churchTile(page)).toBeVisible();
});

test('a multi-category church event stays hidden under its other category when Jesus is off', async ({
	page
}) => {
	await page.addInitScript(() => localStorage.setItem('hendingar:jesus', 'av'));
	await page.goto('/hendingar?kategori=musikk');
	await expect(churchTile(page)).toBeHidden();
	await expect(page.locator('article.tile', { hasText: 'Konsert på Den Blå Time' })).toBeVisible();
});

test('the event’s own page still opens with Jesus off', async ({ page }) => {
	await page.goto('/hendingar');
	const href = await churchTile(page).locator('a.tile__link').getAttribute('href');
	expect(href).toBeTruthy();

	await page.addInitScript(() => localStorage.setItem('hendingar:jesus', 'av'));
	await page.goto(href!);
	await expect(page.getByRole('heading', { level: 1, name: CHURCH })).toBeVisible();
});

test('/meg is not offered to crawlers', async ({ request }) => {
	const html = await (await request.get('/meg')).text();
	expect(html).toMatch(/<meta name="robots" content="noindex"/);
});

test('the notice lines up with the menu bar above it', async ({ page }) => {
	await page.setViewportSize({ width: 1600, height: 900 });
	await page.addInitScript(() => localStorage.setItem('hendingar:jesus', 'av'));
	await page.goto('/hendingar');
	// Where the text starts, not where the box does: the notice is a full-width .shell whose
	// padding is the gutter, and the mark sits inside the same gutter.
	const notice = await page
		.getByText('Kyrkjeliv er skjult')
		.evaluate((el) => el.getBoundingClientRect().x + parseFloat(getComputedStyle(el).paddingLeft));
	const mark = await page.locator('.mast__mark').evaluate((el) => el.getBoundingClientRect().x);
	expect(Math.abs(notice - mark)).toBeLessThanOrEqual(1);
});
