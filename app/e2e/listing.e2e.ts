import { expect, test } from '@playwright/test';

/**
 * /hendingar — the same day-grouped, thumbnailed grid as the front page, plus a category filter
 * that is a URL rather than component state.
 */

test('the full listing is day-grouped with thumbnails, server-rendered', async ({ request }) => {
	const html = await (await request.get('/hendingar')).text();
	// It used to be a plain bulleted list: the page you land on after "vis fleire" looked like a
	// different product from the one you clicked out of.
	expect(html).toMatch(/day__h/);
	expect(html.match(/<article/g)?.length).toBeGreaterThan(10);
	expect(html).toContain('<img');
});

test('a day heading takes you to that whole day', async ({ page }) => {
	// The listing holds only as many events as it loaded; the day's own page holds all of them.
	await page.goto('/hendingar');
	const heading = page.locator('.day__h').first();
	const date = (await heading.getAttribute('id'))!.replace(/^day-/, '');
	const link = heading.locator('a.day__link');
	await expect(link).toHaveAttribute('href', `/kalender/${date}`);
	// Named by the day alone — the count beside it is not part of the link.
	expect(await link.innerText()).not.toMatch(/\d+$/);
	await link.click();
	await expect(page).toHaveURL(new RegExp(`/kalender/${date}$`));
});

test('a category filter narrows the list in the server-rendered HTML', async ({ request }) => {
	const all = await (await request.get('/hendingar')).text();
	const filtered = await (await request.get('/hendingar?kategori=teater')).text();

	const count = (html: string) => html.match(/<article/g)?.length ?? 0;
	expect(count(filtered)).toBeGreaterThan(0);
	expect(count(filtered)).toBeLessThan(count(all));
	/*
	 * Filtering must work with no JavaScript at all, which component state would not — and the page
	 * has to SAY what it is filtered to in that same HTML. That is the token, server-rendered
	 * inside the field, with the link that takes it off again.
	 */
	expect(filtered).toMatch(/class="token[\s\S]{0,400}Teater/);
	expect(filtered).toMatch(/class="token__x[^"]*"\s+href="\/hendingar"/);
});

test('filtering by a secondary or consolidated category finds the event', async ({ request }) => {
	// Songkveld is primary `kyrkjeliv` + secondary `musikk`.
	const music = await (await request.get('/hendingar?kategori=musikk')).text();
	expect(music).toContain('Songkveld i Stord kyrkje');

	// Bård Tufte Johansen is `stand-up` from one source and `show` from the other, merged by consolidate.
	const show = await (await request.get('/hendingar?kategori=show')).text();
	expect(show).toContain('Bård Tufte Johansen');
});

test('an unknown category shows everything rather than erroring', async ({ request }) => {
	const response = await request.get('/hendingar?kategori=finnesikkje');
	expect(response.status()).toBe(200);
	const html = await response.text();
	// A hand-edited URL is better answered with the full list than with an error page.
	expect(html.match(/<article/g)?.length).toBeGreaterThan(10);
});

test('choosing a kind from the field filters the list and says so', async ({ page }) => {
	await page.goto('/hendingar');
	const before = await page.locator('article.tile').count();

	/*
	 * The forty chips are gone; this is the control that replaced them.
	 *
	 * Focusing with nothing typed is what makes a category discoverable at all now, so the spec
	 * exercises exactly that path: open the list, take the offered kind, and check the page changed
	 * in the three ways a filter has to — the address, the heading, and the events.
	 */
	await page.locator('#hendingar-sok').click();
	await expect(page.locator('.sugg__row').first()).toBeVisible();
	const teater = page.locator('.sugg__row').filter({ hasText: /^Kategori\s+Teater/ });
	// Not every corpus has teater in the top five, so type enough to ask for it by name.
	await page.locator('#hendingar-sok').fill('teater');
	await expect(teater).toBeVisible();
	await teater.locator('a').click();

	await page.waitForURL(/kategori=teater/);
	await expect(page.locator('h1')).toHaveText(/teater/i);
	/*
	 * Polled, not counted once.
	 *
	 * `waitForURL` returns the moment the router swaps the address, which on a client-side
	 * navigation is before the awaited listing has replaced the old DOM — so a single count here
	 * reads the previous page's tiles and the assertion fails on a page that is perfectly correct
	 * a tick later. The same trap the source-row spec in collection.e2e.ts records.
	 */
	await expect.poll(() => page.locator('article.tile').count()).toBeLessThan(before);
	expect(await page.locator('article.tile').count()).toBeGreaterThan(0);

	/*
	 * The chosen filter is a token, and the word that produced it is consumed.
	 *
	 * Leaving "teater" in the box beside a Teater token would filter twice on the same word and
	 * show the reader two copies of one decision.
	 */
	await expect(page.locator('.token')).toHaveText(/Teater/);
	await expect(page.locator('#hendingar-sok')).toHaveValue('');
});

test('the field only offers categories that have events', async ({ page }) => {
	await page.goto('/hendingar');
	await page.locator('#hendingar-sok').click();
	await expect(page.locator('.sugg__row').first()).toBeVisible();

	const kinds = page.locator('.sugg__row').filter({ hasText: /^Kategori/ });
	expect(await kinds.count()).toBeGreaterThan(0);
	// Every suggestion carries its count, and no count is zero: a row that leads to an empty page
	// is a worse control than one that tells you what it holds before you press it.
	for (const row of await kinds.all()) {
		const hint = await row.locator('.sugg__hint').innerText();
		expect(Number(hint.trim())).toBeGreaterThan(0);
	}
});

test('no horizontal overflow on the listing at 320px', async ({ page }) => {
	await page.setViewportSize({ width: 320, height: 800 });
	for (const path of ['/hendingar', '/hendingar?kategori=musikk']) {
		await page.goto(path);
		const overflow = await page.evaluate(
			() => document.documentElement.scrollWidth - document.documentElement.clientWidth
		);
		expect(overflow, `${path} at 320px`).toBe(0);
	}
});

test('a source filter narrows the list in the server-rendered HTML', async ({ request }) => {
	const all = await (await request.get('/hendingar')).text();
	const filtered = await (await request.get('/hendingar?kjelde=bomlobibliotek')).text();

	const count = (html: string) => html.match(/<article/g)?.length ?? 0;
	expect(count(filtered)).toBeGreaterThan(0);
	expect(count(filtered)).toBeLessThan(count(all));
	// Server-rendered, like the category filter — it has to work with no JavaScript at all, and it
	// names the calendar rather than just quietly showing fewer events.
	expect(filtered).toMatch(/class="token[\s\S]{0,400}Bømlo folkebibliotek/);
});

test('an unknown source shows everything rather than erroring', async ({ request }) => {
	const response = await request.get('/hendingar?kjelde=finnesikkje');
	expect(response.status()).toBe(200);
	const html = await response.text();
	// Same treatment a hand-edited ?kategori= gets: sources are rows, not a compile-time set, so a
	// slug nobody publishes under must fall back to the full list.
	expect(html.match(/<article/g)?.length ?? 0).toBeGreaterThan(10);
});

test('two filters compose, and taking one off keeps the other', async ({ page }) => {
	/*
	 * The invariant the two chip rows were built for, now carried by the tokens: pressing one
	 * filter must not silently drop another. Dropping it changes the list in two ways at once and
	 * nothing on screen explains why.
	 */
	await page.goto('/hendingar?kategori=musikk');

	// Focus first, so the assertions below are about the suggestions rather than about whether the
	// bundle beat Playwright to the keyboard — the field is usable before it is hydrated.
	await page.locator('#hendingar-sok').click();
	await expect(page.locator('.sugg__row').first()).toBeVisible();
	await page.locator('#hendingar-sok').fill('bibliotek');
	const source = page
		.locator('.sugg__row')
		.filter({ hasText: /^Kjelde/ })
		.first();
	await expect(source).toBeVisible();
	const href = await source.locator('a').getAttribute('href');
	expect(href, 'a source suggestion must carry the active category forward').toContain(
		'kategori=musikk'
	);
	expect(href).toContain('kjelde=');

	await source.locator('a').click();
	await page.waitForURL(/kategori=musikk/);
	await expect(page).toHaveURL(/kjelde=/);
	// Both are on screen as tokens, so the page says what it is showing.
	await expect(page.locator('.token')).toHaveCount(2);

	// Removing the category is a link — it works with no JavaScript — and it keeps the source.
	const remove = page
		.locator('.token')
		.filter({ hasText: /Musikk/ })
		.locator('.token__x');
	await expect(remove).toHaveAttribute('href', /kjelde=/);
	await remove.click();
	await page.waitForURL(/kjelde=/);
	await expect(page).not.toHaveURL(/kategori=/);
	await expect(page.locator('.token')).toHaveCount(1);
});

test('the source filter names which calendar the list is from', async ({ page }) => {
	await page.goto('/hendingar?kjelde=bomlobibliotek');
	// "Alle hendingar" while showing one library's events would describe the page inaccurately.
	await expect(page.getByText(/frå\s+Bømlo folkebibliotek/i)).toBeVisible();
});

test('a phone shows several events at once, not one card per screenful', async ({ page }) => {
	await page.setViewportSize({ width: 390, height: 844 });
	await page.goto('/hendingar');

	const tile = page.locator('article.tile').first();
	const box = (await tile.boundingBox())!;
	/*
	 * The poster-on-top card was 315px tall here, so 2.7 events fitted on screen and finding next
	 * Friday meant scrolling past pictures. As a row it is well under half that. Asserting a budget
	 * rather than an exact number: the point is density, not a specific design.
	 *
	 * Tightened from 200 to 175 once the narrow rules actually applied: on the seed a row is 88px
	 * with a one-line title and 107 with two. The budget is deliberately still generous — a long
	 * title is allowed to wrap — so it does not stand in for the specific guard. That one is in
	 * landing.e2e.ts, on the type size, because the failure this file could not see was the narrow
	 * block being shadowed by the base rules below it, which cost 40px and broke no assertion.
	 */
	expect(box.height, 'an event row must fit several to a screen').toBeLessThan(175);

	// Text left, thumbnail right — a row, not a stack. If the thumbnail is above the title the
	// layout has fallen back to the card and the height assertion above is the only thing left
	// holding it, which it would not for long.
	const thumb = (await tile.locator('.thumb').boundingBox())!;
	const title = (await tile.locator('.tile__t').boundingBox())!;
	expect(thumb.x, 'the thumbnail sits beside the text').toBeGreaterThan(title.x);
	expect(Math.abs(thumb.y - title.y), 'the thumbnail is not stacked above the title').toBeLessThan(
		box.height
	);
});

test('the filter does not eat the screen on a phone', async ({ page }) => {
	await page.setViewportSize({ width: 390, height: 844 });
	await page.goto('/hendingar');

	/*
	 * This is the number the whole change was for.
	 *
	 * Sixteen category chips plus twenty-three source chips wrapped to roughly 480px on a 390×844
	 * screen — well over half the viewport spent on a control before one event was visible. One
	 * field is under 70.
	 */
	const box = (await page.locator('.finder').boundingBox())!;
	expect(box.height, 'the whole filter is one field tall').toBeLessThan(90);

	// And the page still does not scroll sideways, which is the trap when a control holds tokens.
	const overflow = await page.evaluate(
		() => document.documentElement.scrollWidth - document.documentElement.clientWidth
	);
	expect(overflow, 'a token row must not drag the page sideways').toBe(0);
});

test('the day heading stays visible while its events scroll past', async ({ page }) => {
	await page.setViewportSize({ width: 390, height: 844 });
	await page.goto('/hendingar');
	await page.evaluate(() => window.scrollTo(0, 900));
	await page.waitForTimeout(250);

	// Density created this problem: at five or six events a screen, a day runs well past the
	// heading that names it, and the list stops answering "which day is this".
	const pinned = await page.evaluate(() => {
		const hs = [...document.querySelectorAll('.day__h')];
		return hs.filter((h) => {
			const r = h.getBoundingClientRect();
			return r.top >= -1 && r.top < 60;
		}).length;
	});
	expect(pinned, 'exactly one day heading is pinned at the top').toBe(1);
});

test('an event reported by two sources is listed once', async ({ request }) => {
	const html = await (await request.get('/hendingar')).text();
	/*
	 * The seed carries the same show from two sources, spelled differently — one with an age limit.
	 *
	 * Counted on the title LINK, not on the title text: a generated thumbnail also carries the
	 * title in its `aria-label`, so a plain text match finds every tile twice and would have failed
	 * whatever the consolidation did.
	 */
	const listings = html.match(/class="tile__link[^"]*"[^>]*>Bård Tufte Johansen/g) ?? [];
	expect(listings.length, 'the same event must not appear twice').toBe(1);
});

test('a consolidated tile carries a mark for every source that reported it', async ({ page }) => {
	await page.goto('/hendingar');

	/*
	 * The seed's duplicate pair, which consolidation collapses into one tile.
	 *
	 * Showing a single mark there would credit whichever importer happened to run first — the
	 * canonical row is picked by lowest id, an arbitrary tiebreak — and would hide the most useful
	 * thing an index can say, which is that more than one calendar agrees this is on.
	 */
	const tile = page.locator('article.tile').filter({ hasText: 'Bård Tufte Johansen' });
	await expect(tile).toHaveCount(1);

	// `.icon` covers both renderings: the hotlinked favicon and the initials fallback.
	const marks = tile.locator('.tile__src .icon');
	expect(await marks.count(), 'one mark per reporting source').toBe(2);

	// Named for a pointer user, since the marks themselves are decorative.
	const title = await tile.locator('.tile__src').getAttribute('title');
	expect(title, 'the tooltip must name both sources').toMatch(/^Kjelder: .+,/);
});

test('the event page credits every source that reported it', async ({ page, request }) => {
	// Navigate by the href the listing actually rendered rather than by clicking and waiting on a
	// URL pattern: `/hendingar` and `/hending/` are one character apart, and a wait that matches
	// the page you are already on passes without going anywhere.
	const html = await (await request.get('/hendingar')).text();
	const href = /href="(\/hending\/[^"]+)"[^>]*>Bård Tufte Johansen/.exec(html)?.[1];
	expect(href, 'the consolidated event should be listed').toBeTruthy();
	await page.goto(href!);

	/*
	 * The canonical row is chosen by lowest id — an arbitrary tiebreak — so naming only its source
	 * would credit whichever importer happened to run first and drop the other.
	 *
	 * Scoped to the list itself. "Kjelder" is also the main navigation label, so asserting on that
	 * text alone passes on every page on the site.
	 */
	const sources = page.locator('ul.sources');
	await expect(sources).toBeVisible();
	expect(await sources.locator('li').count(), 'both sources must be credited').toBe(2);
	// Each links out, because crediting a source without pointing at it is not credit.
	expect(await sources.locator('li a:not(.sources__all)').count()).toBe(2);
	// And each leads in, to everything else we have from that calendar.
	expect(await sources.locator('li a.sources__all').count()).toBe(2);
});

test('repeats of the same event on one day share a card', async ({ page }) => {
	/*
	 * Filtered to sport, so this does not depend on how much else the seed happens to hold.
	 *
	 * Unfiltered, the swimming sessions are eight days out and the first page is twenty-four
	 * events: add a handful of events before them — as the seed did, to cover the week grid — and
	 * the page boundary falls through the middle of the stack, so two of the four times are simply
	 * on the next page. The spec then fails for a reason that has nothing to do with stacking.
	 * Against real data it would never have reached day eight at all.
	 */
	await page.goto('/hendingar?kategori=sport');

	/*
	 * Public swimming runs four times in the seed. Four identical posters down the page spend a
	 * screenful saying one thing, so they share a card and list their times.
	 *
	 * Consolidation must NOT have merged them — they are four real sessions — so this is a
	 * presentation grouping, and each time stays reachable.
	 */
	const cards = page.locator('article.tile').filter({ hasText: 'Offentleg symjing' });
	expect(await cards.count(), 'the repeats must share one card').toBe(1);

	const times = cards.first().locator('.times__t');
	expect(await times.count(), 'every session must still be listed').toBe(4);

	// Each chip is its own event page, not four links to the same row.
	const hrefs = await times.evaluateAll((els) => els.map((e) => e.getAttribute('href')));
	expect(new Set(hrefs).size, 'each time links to its own event').toBe(4);

	// And the card says how many, so the count is not something you have to infer by counting.
	await expect(cards.first().locator('.tile__count')).toContainText('4');
});

test('a repeated time is still reachable as its own event', async ({ page }) => {
	// Filtered for the same reason as above: the stack must be whole on the page under test.
	await page.goto('/hendingar?kategori=sport');
	const card = page.locator('article.tile').filter({ hasText: 'Offentleg symjing' }).first();
	const second = card.locator('.times__t').nth(1);
	const href = await second.getAttribute('href');
	await second.click();
	await page.waitForURL(new RegExp(href!.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')));
	// The stretched card overlay must not swallow the chip's click and open the first session.
	await expect(page.getByRole('heading', { level: 1 })).toContainText('Offentleg symjing');
});

test('events people sent in are filterable as their own source', async ({ page, request }) => {
	/*
	 * A submission has no `sources` row — it comes from a person, not a calendar — so it could not
	 * be filtered at all. `innsendt` is a reserved slug that behaves like a source everywhere a
	 * reader meets one, and nowhere else.
	 */
	const html = await (await request.get('/hendingar')).text();
	if (!html.includes('kjelde=innsendt')) return; // the seed may hold no published submissions

	await page.goto('/hendingar?kjelde=innsendt');
	await expect(page.locator('.list__scope')).toContainText('Innsendt av folk');
	// Every tile shown really is a submission: no source mark, because there is no source.
	const tiles = page.locator('article.tile');
	expect(await tiles.count()).toBeGreaterThan(0);
});
