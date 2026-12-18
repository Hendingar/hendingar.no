import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { createRawSnippet } from 'svelte';
import { render } from 'vitest-browser-svelte';
import { AREAS } from '@hendingar/core/area';
import { CATEGORIES } from '@hendingar/core/taxonomy';
import ContentPrefs from './ContentPrefs.svelte';
import Switch from './Switch.svelte';
import { showAllContent } from '../../content-prefs.svelte.ts';
import '../../styles/brand.css';

/**
 * The /meg controls in a real browser: area & category checkboxes, live CSS hiding (including
 * empty day groups and explicit overrides), the Arne Næss info box, and the contrast of Switch.
 */

describe('ContentPrefs', () => {
	beforeEach(() => {
		localStorage.removeItem('hendingar:skjul');
		localStorage.removeItem('hendingar:jesus');
		showAllContent();
	});

	afterEach(() => {
		showAllContent();
	});

	it('renders checkboxes for Stord, Bømlo and every category, all checked by default', async () => {
		const { getByRole } = render(ContentPrefs);

		for (const area of AREAS) {
			await expect.element(getByRole('checkbox', { name: area.label })).toBeChecked();
		}
		await expect.element(getByRole('checkbox', { name: 'Kyrkjeliv (Jesus)' })).toBeChecked();
		await expect.element(getByRole('checkbox', { name: 'Musikk' })).toBeChecked();
		await expect.element(getByRole('checkbox', { name: 'Kino' })).toBeChecked();

		const allBoxes = document.querySelectorAll('input[type="checkbox"]');
		expect(allBoxes).toHaveLength(AREAS.length + CATEGORIES.length);
	});

	it('hides unchecked categories, unchecked areas, and empty day groups while honouring overrides', async () => {
		const { getByRole } = render(ContentPrefs);

		const fixture = document.createElement('div');
		fixture.innerHTML = `
			<section data-day-group id="day-mixed">
				<ul>
					<li><article id="ev-church" data-category="kyrkjeliv" data-area="stord">Songkveld</article></li>
					<li><article id="ev-church-concert" data-category="musikk kyrkjeliv" data-area="stord">Julekonsert i kyrkja</article></li>
					<li><article id="ev-kino" data-category="kino" data-area="bomlo">Film</article></li>
					<li><article id="ev-music" data-category="musikk" data-area="stord">Konsert</article></li>
				</ul>
			</section>
			<section data-day-group id="day-multi-only">
				<ul>
					<li><article id="ev-multi-only" data-category="musikk kyrkjeliv" data-area="stord">Kyrkjekonsert åleine</article></li>
				</ul>
			</section>
			<section data-day-group id="day-bomlo-only">
				<ul>
					<li><article id="ev-bomlo" data-category="musikk" data-area="bomlo">Bømlo-konsert</article></li>
				</ul>
			</section>
			<div data-show-all>
				<article id="ev-hearted" data-category="kyrkjeliv" data-area="bomlo">Hjarta</article>
			</div>
		`;
		document.body.appendChild(fixture);

		try {
			const churchBox = getByRole('checkbox', { name: 'Kyrkjeliv (Jesus)' });
			const bomloBox = getByRole('checkbox', { name: 'Bømlo' });

			await churchBox.click();
			await expect.element(churchBox).not.toBeChecked();
			expect(getComputedStyle(document.getElementById('ev-church')!).display).toBe('none');
			expect(getComputedStyle(document.getElementById('ev-church-concert')!).display).toBe('none');
			expect(getComputedStyle(document.getElementById('day-multi-only')!).display).toBe('none');
			expect(getComputedStyle(document.getElementById('ev-music')!).display).not.toBe('none');
			expect(getComputedStyle(document.getElementById('ev-hearted')!).display).not.toBe('none');
			expect(document.documentElement.dataset.jesus).toBe('av');

			await bomloBox.click();
			await expect.element(bomloBox).not.toBeChecked();
			expect(getComputedStyle(document.getElementById('ev-kino')!).display).toBe('none');
			expect(getComputedStyle(document.getElementById('ev-bomlo')!).display).toBe('none');
			// The day that held only a Bømlo event collapses completely; the mixed day stays.
			expect(getComputedStyle(document.getElementById('day-bomlo-only')!).display).toBe('none');
			expect(getComputedStyle(document.getElementById('day-mixed')!).display).not.toBe('none');
			// Hearted events stay visible even when both their area and category are unchecked.
			expect(getComputedStyle(document.getElementById('ev-hearted')!).display).not.toBe('none');

			// Reset restores every checkbox and makes everything visible again.
			await getByRole('button', { name: /vis alt/i }).click();
			await expect.element(churchBox).toBeChecked();
			await expect.element(bomloBox).toBeChecked();
			expect(getComputedStyle(document.getElementById('ev-church')!).display).not.toBe('none');
			expect(getComputedStyle(document.getElementById('day-bomlo-only')!).display).not.toBe('none');
		} finally {
			fixture.remove();
		}
	});

	it('includes the Arne Næss info box explaining switches vs filters and checkboxes', () => {
		const { container } = render(ContentPrefs);
		const aside = container.querySelector('aside.semantics');
		expect(aside).not.toBeNull();
		expect(aside?.textContent).toContain('En del elementære logiske emner');
		expect(aside?.textContent).toContain('Arne Næss');
		expect(aside?.textContent).toContain('presisering');
		expect(aside?.textContent).toContain('Slik les du boksane:');
	});

	it('fits inside a 320px mobile column without overflowing sideways', () => {
		const host = document.createElement('div');
		host.style.width = '280px'; // 320px viewport minus 2 × 1.25rem gutter
		document.body.appendChild(host);
		try {
			render(ContentPrefs, { target: host });
			expect(host.scrollWidth).toBeLessThanOrEqual(host.clientWidth);
		} finally {
			host.remove();
		}
	});
});

describe('Switch contrast', () => {
	it('shifts rail fill, thumb position and single state label between På and Av', async () => {
		const children = createRawSnippet(() => ({ render: () => '<span>Forklaring.</span>' }));
		let on = true;
		const { container, getByRole, rerender } = render(Switch, {
			id: 'tel',
			label: 'Tel besøka mine',
			on,
			onToggle: () => {
				on = !on;
			},
			children
		});
		const sw = getByRole('switch', { name: /tel besøka mine/i });
		await expect.element(sw).toHaveAttribute('aria-checked', 'true');

		const rail = container.querySelector<HTMLElement>('.switch__rail')!;
		const thumb = container.querySelector<HTMLElement>('.switch__thumb')!;
		const state = container.querySelector<HTMLElement>('.switch__state')!;

		expect(state.textContent?.trim()).toBe('På');
		const onBg = getComputedStyle(rail).backgroundColor;
		const onLeft = thumb.getBoundingClientRect().left;
		expect(onBg).toBe('rgb(247, 169, 138)');

		await sw.click();
		await rerender({
			id: 'tel',
			label: 'Tel besøka mine',
			on,
			onToggle: () => {
				on = !on;
			},
			children
		});
		await expect.element(sw).toHaveAttribute('aria-checked', 'false');
		expect(state.textContent?.trim()).toBe('Av');
		await expect.poll(() => getComputedStyle(rail).backgroundColor).toBe('rgb(22, 34, 59)');
		await expect.poll(() => thumb.getBoundingClientRect().left).toBeLessThan(onLeft);
	});
});
