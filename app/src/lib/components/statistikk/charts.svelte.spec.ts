import { describe, expect, it } from 'vitest';
import { render } from 'vitest-browser-svelte';
import BarList from './BarList.svelte';
import HourGrid from './HourGrid.svelte';
import WeekBars from './WeekBars.svelte';
import '../../styles/brand.css';

/** The /statistikk charts, in a real browser — the only place a bar has a height. */

const WEEKS = [
	'2026-11-02',
	'2026-11-09',
	'2026-11-16',
	'2026-11-23',
	'2026-11-30',
	'2026-12-07',
	'2026-12-14'
].map((week, i) => ({ week, value: [0, 12, 40, 35, 80, 120, 64][i] ?? 0 }));

describe('WeekBars', () => {
	it('leaves out the weeks before the counter started, rather than drawing them as zero', () => {
		const { container } = render(WeekBars, {
			title: 'Besøk per veke',
			unit: 'besøk',
			rows: WEEKS,
			since: '2026-11-19' // a Thursday: its whole week counts
		});
		expect(container.querySelectorAll('.weeks__slot')).toHaveLength(5);
		expect(container.querySelector('.weeks__total')?.textContent).toContain('339 besøk på 5 veker');
	});

	it('scales the tallest week to the full height', () => {
		const { container } = render(WeekBars, {
			title: 'x',
			unit: 'besøk',
			rows: WEEKS,
			since: '2026-11-02'
		});
		const fills = [...container.querySelectorAll<HTMLElement>('.weeks__fill')];
		const tallest = Math.max(...fills.map((f) => f.getBoundingClientRect().height));
		const slot = container.querySelector('.weeks__slot')!.getBoundingClientRect().height;
		expect(Math.abs(tallest - slot)).toBeLessThanOrEqual(2);
	});

	it('says plainly when nothing has been counted yet', () => {
		const { container } = render(WeekBars, { title: 'x', unit: 'besøk', rows: WEEKS, since: null });
		expect(container.textContent).toContain('Ingen tal enno');
		expect(container.querySelector('.weeks__bars')).toBeNull();
	});
});

describe('BarList', () => {
	it('shows every bucket with its count and share, including the empty ones', () => {
		const { container } = render(BarList, {
			title: 'Kom via',
			unit: 'besøk',
			rows: [
				{ label: 'Søkjemotor', value: 75 },
				{ label: 'Sosiale medium', value: 25 },
				{ label: 'KI-assistent', value: 0 }
			]
		});
		const rows = [...container.querySelectorAll('.bars__row')].map((r) => r.textContent);
		expect(rows).toHaveLength(3);
		expect(rows[0]).toContain('75 %');
		expect(rows[2]).toContain('KI-assistent');
	});
});

describe('HourGrid', () => {
	it('names the busiest hour in words, on the Oslo clock', () => {
		const { container } = render(HourGrid, {
			cells: [
				{ dow: 5, hour: 20, pageViews: 90 },
				{ dow: 1, hour: 8, pageViews: 10 }
			]
		});
		expect(container.textContent).toContain('Travlast: fredag kl. 20–21');
		expect(container.querySelectorAll('.heat__cell')).toHaveLength(7 * 24);
	});
});
