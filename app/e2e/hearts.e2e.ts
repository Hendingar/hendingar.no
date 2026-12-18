import { expect, test, type Locator, type Page } from '@playwright/test';

/**
 * Hearting, end to end.
 *
 * Worth testing here rather than in a unit test: the feature is a conversation between
 * localStorage, an optimistic UI and a server count, and every bug it can have lives in the seams
 * between those.
 *
 * Two rules make these hermetic (CLAUDE.md rule 6). The heart COUNT is shared state — one database,
 * tests running in parallel — so every test works on its own event and asserts a *change* rather
 * than an absolute number. Whether this browser has hearted something is per-context and needs no
 * such care.
 */

/** A tile nobody else in this file touches. */
const tile = (page: Page, n: number) => page.locator('article.tile').nth(n);

/** The heart count on the "Meg" icon in the menu bar — there only once something is hearted. */
const menuCount = (page: Page) => page.locator('nav a[href="/meg"] .mast__count');

async function countOf(t: Locator): Promise<number> {
	const n = t.locator('.heart__n');
	return (await n.count()) === 0 ? 0 : Number(((await n.textContent()) ?? '0').trim());
}

test('hearting persists across a reload and shows on the Meg icon', async ({ page }) => {
	await page.goto('/hendingar');

	// No count until something is hearted: a permanent zero would advertise a feature the reader
	// has not used, on every page, forever.
	await expect(menuCount(page)).toHaveCount(0);

	const target = tile(page, 0);
	/*
	 * `textContent`, not `innerText`. The tile heading is uppercased in CSS, so `innerText` returns
	 * "UTSTILLING: HAVET OG OSS" and would never match the DOM text this is compared against.
	 */
	const title = ((await target.getByRole('heading').first().textContent()) ?? '').trim();
	const before = await countOf(target);
	const heart = target.locator('button.heart');
	await expect(heart).toHaveAttribute('aria-pressed', 'false');

	await heart.click();
	await expect(heart).toHaveAttribute('aria-pressed', 'true');
	await expect(target.locator('.heart__n')).toHaveText(String(before + 1));

	await expect(menuCount(page)).toBeVisible();
	await expect(page.locator('nav a[href="/meg"]')).toHaveAccessibleName('Meg, 1 hjarta');

	// Survives a reload, which is the whole point of localStorage here.
	await page.reload();
	await expect(tile(page, 0).locator('button.heart')).toHaveAttribute('aria-pressed', 'true');
	await expect(menuCount(page)).toBeVisible();

	await page.goto('/hjarta');
	await expect(page.getByRole('heading', { level: 1, name: /hjarta/i })).toBeVisible();
	await expect(page.locator('article.tile')).toHaveCount(1);
	await expect(page.locator('article.tile').first()).toContainText(title);
});

test('hearting does not open the event', async ({ page }) => {
	await page.goto('/hendingar');
	// The tile is one big stretched link, so the heart has to claim its own click.
	await tile(page, 1).locator('button.heart').click();
	await expect(page).toHaveURL(/\/hendingar$/);
});

test('un-hearting removes it everywhere, including the menu', async ({ page }) => {
	await page.goto('/hendingar');
	const target = tile(page, 2);
	const before = await countOf(target);
	const heart = target.locator('button.heart');

	await heart.click();
	await expect(heart).toHaveAttribute('aria-pressed', 'true');
	await expect(target.locator('.heart__n')).toHaveText(String(before + 1));
	await expect(menuCount(page)).toBeVisible();

	await heart.click();
	await expect(heart).toHaveAttribute('aria-pressed', 'false');
	// The count goes back down rather than leaving a phantom behind.
	expect(await countOf(tile(page, 2))).toBe(before);
	await expect(menuCount(page)).toHaveCount(0);

	await page.goto('/hjarta');
	await expect(page.getByText(/ikkje hjarta noko enno/i)).toBeVisible();
});

test('the count is public; the list of what you hearted is not', async ({ page, context }) => {
	/*
	 * Latency, injected — the same trick the un-hearting race below uses, and for the same reason.
	 *
	 * The count on the tapping browser moves optimistically, before the request is even sent
	 * (HeartButton.svelte: `override` is set, then `toggleHeart` is awaited). So asserting it says
	 * nothing about whether the server has counted anything, and the second browser below reads a
	 * fresh server render. On a fast local round trip the write always happened to land first and
	 * this passed; on CI it did not, and the test failed intermittently for reasons that had
	 * nothing to do with what it was testing.
	 *
	 * Delaying the write makes that ordering deterministic instead of lucky: without the wait added
	 * below, this now fails every single time rather than one run in twenty.
	 */
	await page.route('**/*', async (route) => {
		if (route.request().method() === 'POST') await new Promise((r) => setTimeout(r, 400));
		await route.continue();
	});

	await page.goto('/hendingar');
	const target = tile(page, 3);
	const before = await countOf(target);

	/*
	 * Wait for the write, not for the optimistic number.
	 *
	 * Matched on the last path segment because a remote function's URL carries a per-build hash
	 * (`/_app/remote/<hash>/toggleHeart`) and the name is the only stable part of it.
	 */
	const counted = page.waitForResponse((response) =>
		new URL(response.url()).pathname.endsWith('/toggleHeart')
	);
	await target.locator('button.heart').click();
	await expect(target.locator('.heart__n')).toHaveText(String(before + 1));
	await counted;

	/*
	 * A second browser sees the count and none of the hearts.
	 *
	 * This is the whole privacy shape of the feature in one assertion: how many people hearted
	 * something is public, which events YOU hearted never leaves your browser.
	 */
	const other = await context.browser()!.newContext();
	const stranger = await other.newPage();
	await stranger.goto(new URL('/hendingar', page.url()).toString());
	const strangerTile = tile(stranger, 3);
	expect(await countOf(strangerTile)).toBeGreaterThanOrEqual(before + 1);
	await expect(strangerTile.locator('button.heart')).toHaveAttribute('aria-pressed', 'false');
	await expect(menuCount(stranger)).toHaveCount(0);
	await other.close();
});

test('hearting and un-hearting quickly leaves it un-hearted', async ({ page }) => {
	/*
	 * The regression this exists for.
	 *
	 * The button used to drop a tap that arrived while a request was in flight, and to undo the
	 * local change if that request failed. Together those left the event hearted after a fast
	 * heart-then-unheart — a race that only showed up on a slow enough round trip, which is why it
	 * passed locally and failed in CI.
	 */
	/*
	 * Latency, injected.
	 *
	 * Without it this passes against the broken version too: locally the round trip is fast enough
	 * that the second tap always lands after the first has settled. CI was slow enough to catch it,
	 * which is a terrible way to find out. Delaying the write makes the race deterministic here.
	 */
	await page.route('**/*', async (route) => {
		if (route.request().method() === 'POST') {
			await new Promise((r) => setTimeout(r, 400));
		}
		await route.continue();
	});

	await page.goto('/hendingar');
	const heart = tile(page, 4).locator('button.heart');

	/*
	 * Wait for the button to be live before racing it.
	 *
	 * This spec flaked on main (#236): eight taps, and the heart ended up ON. The local toggle is
	 * synchronous, so `aria-pressed` is exactly the parity of the taps the button received — ending
	 * on means one tap was lost, and the only place one can be lost is before hydration, when the
	 * server-rendered button has no handler yet. Playwright taps at `load`, which is before
	 * hydration (CLAUDE.md). That gap is not what this spec is about, so close it first: tap until
	 * the button answers, then put it back, then race.
	 */
	await expect(async () => {
		await heart.click();
		await expect(heart).toHaveAttribute('aria-pressed', 'true', { timeout: 500 });
	}).toPass();
	await heart.click();
	await expect(heart).toHaveAttribute('aria-pressed', 'false');

	for (let i = 0; i < 4; i += 1) {
		await heart.click();
		await heart.click();
	}

	await expect(heart).toHaveAttribute('aria-pressed', 'false');
	await page.goto('/hjarta');
	await expect(page.getByText(/ikkje hjarta noko enno/i)).toBeVisible();
});

test('an empty Hjarta page says so rather than showing an empty grid', async ({ page }) => {
	await page.goto('/hjarta');
	await expect(page.getByText(/ikkje hjarta noko enno/i)).toBeVisible();
	await expect(page.locator('article.tile')).toHaveCount(0);
});

test('the Hjarta page is not offered to crawlers', async ({ request }) => {
	// Per-visitor content with nothing to index, and nothing we would want indexed.
	const html = await (await request.get('/hjarta')).text();
	expect(html).toMatch(/<meta name="robots" content="noindex"/);
});
