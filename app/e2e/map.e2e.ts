import { test, expect } from '@playwright/test';

test('the open map follows Pils, the listing and saved area preferences', async ({ page }) => {
	await page.setViewportSize({ width: 390, height: 844 });
	// Exercise the local UI without contacting a tile server in CI.
	await page.route('https://tile.openstreetmap.org/**', (route) =>
		route.fulfill({
			contentType: 'image/svg+xml',
			body: '<svg xmlns="http://www.w3.org/2000/svg" width="256" height="256"/>'
		})
	);
	await page.goto('/hendingar?pils=ja');
	const show = page.getByRole('button', { name: 'Vis på kart' });
	await expect(async () => {
		if (await show.isVisible()) await show.click();
		await expect(page.getByRole('button', { name: 'Vis liste' })).toBeVisible({ timeout: 800 });
	}).toPass({ timeout: 10000 });
	const pins = page.getByRole('button', { name: /treff ved/ });
	await expect(pins.first()).toBeVisible();
	await pins.first().click();
	await expect(page.getByRole('link', { name: /Bård Tufte Johansen/ }).first()).toBeVisible();
	await expect(page.getByText(/Bokbad med Åsta Nordmark/)).toHaveCount(0);
	await page.getByRole('link', { name: 'Slå av', exact: true }).click();
	await expect(page).toHaveURL(/\/hendingar$/);
	await expect(page.locator('.map')).toBeVisible();
	await page.getByRole('button', { name: 'Vis liste' }).click();
	await expect(page.getByText(/Bokbad med Åsta Nordmark/).first()).toBeVisible();
	await page.evaluate(() =>
		localStorage.setItem('hendingar:skjul', JSON.stringify({ areas: ['stord'] }))
	);
	await page.goto('/hendingar?pils=ja');
	await show.click();
	await expect(page.getByText(/0 av 0 hendingar på kartet/)).toBeVisible();
});
