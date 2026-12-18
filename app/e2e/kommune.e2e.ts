import { expect, test } from '@playwright/test';

/**
 * The Stord/Bømlo chip on every card: it says where, and tapping it filters to there.
 *
 * The seed has both sides: the library's events are in Bømlo, Stord kulturhus's in Stord, and
 * "Sjakk i biblioteket" is the library's.
 */

const BOMLO_EVENT = 'Sjakk i biblioteket';

test('a card names its area, and the chip filters the listing to it', async ({ page }) => {
	await page.goto('/hendingar');
	const tile = page.locator('article.tile', { hasText: BOMLO_EVENT });
	const chip = tile.locator('a.tile__area');
	await expect(chip).toHaveText(/Bømlo/);
	await expect(page.locator('a.tile__area', { hasText: 'Stord' }).first()).toBeVisible();

	await chip.click();
	await expect(page).toHaveURL(/\?kommune=bomlo$/);
	await expect(page.getByRole('heading', { level: 1 })).toHaveText('Hendingar i Bømlo');
	await expect(page.locator('article.tile', { hasText: BOMLO_EVENT })).toBeVisible();
	// Only Bømlo is left: no Stord chip anywhere on the list.
	await expect(page.locator('a.tile__area', { hasText: 'Stord' })).toHaveCount(0);

	// Tapping the chosen area again takes it off.
	const chosen = page.locator('article.tile', { hasText: BOMLO_EVENT }).locator('a.tile__area');
	await expect(chosen).toHaveAttribute('aria-current', 'true');
	await chosen.click();
	await expect(page).toHaveURL(/\/hendingar$/);
	await expect(page.locator('a.tile__area', { hasText: 'Stord' }).first()).toBeVisible();
});

test('the area filter works without JavaScript and keeps the other filters', async ({
	browser
}) => {
	const context = await browser.newContext({ javaScriptEnabled: false });
	const page = await context.newPage();
	await page.goto('/hendingar?kommune=stord');
	await expect(page.locator('article.tile').first()).toBeVisible();
	await expect(page.locator('article.tile', { hasText: BOMLO_EVENT })).toHaveCount(0);
	await expect(page.locator('a.tile__area', { hasText: 'Bømlo' })).toHaveCount(0);
	await context.close();
});

test('the chip on the front page goes to the filtered listing', async ({ page }) => {
	await page.goto('/');
	const href = await page.locator('a.tile__area').first().getAttribute('href');
	expect(href).toMatch(/^\/hendingar\?kommune=(stord|bomlo)$/);
});
