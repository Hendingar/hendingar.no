import { expect, test } from '@playwright/test';

test('Pils filters the ordinary listing after Sjå hendingar and persists', async ({ page }) => {
	await page.goto('/meg');
	const toggle = page.getByRole('switch', { name: 'Pils' });
	const browse = page.getByRole('link', { name: 'Sjå hendingar', exact: true });
	const notice = page.getByText('Pils er på', { exact: false });
	await expect(toggle).not.toBeChecked();
	await toggle.click();
	await expect(toggle).toBeChecked();
	await expect(page.locator('article.tile')).toHaveCount(0);
	await browse.click();
	await expect(page).toHaveURL(/\/hendingar$/);
	await expect(notice).toBeVisible();
	await expect(page.locator('article[data-category="kino"]')).toHaveCount(0);
	await page.reload();
	await expect(notice).toBeVisible();
	await page.getByRole('link', { name: 'Endre filter', exact: true }).click();
	await expect(toggle).toBeChecked();
	await toggle.click();
	await browse.click();
	await expect(page).toHaveURL(/\/hendingar$/);
	await expect(notice).toHaveCount(0);
	await expect(page.locator('article.tile').first()).toBeVisible();
});
