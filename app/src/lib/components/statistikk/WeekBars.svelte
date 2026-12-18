<script lang="ts">
	import { isoWeekKey, isoWeekStart } from '@hendingar/core/datetime';
	import { formatCount as n } from '../../content/statistikk.ts';

	/**
	 * One measure, one bar per ISO week. Small multiples on /statistikk: each chart is a single
	 * series on its own axis, never two measures sharing one.
	 *
	 * Weeks before the counter existed are left out rather than drawn as zero — a row of empty
	 * weeks would read as nobody visiting, when the truth is nobody was counting.
	 */
	let {
		title,
		unit,
		rows,
		since = null
	}: {
		title: string;
		/** Plural noun for the tooltip and table: "besøk", "hjarte". */
		unit: string;
		rows: { week: string; value: number }[];
		/** First day this counter has data for; null when it has none yet. */
		since?: string | null;
	} = $props();

	const shown = $derived(
		since === null ? [] : rows.filter((r) => r.week >= isoWeekStart(isoWeekKey(since)))
	);
	const max = $derived(Math.max(1, ...shown.map((r) => r.value)));
	const total = $derived(shown.reduce((sum, r) => sum + r.value, 0));

	/**
	 * First, last, and every fourth week between — except one so near the last that the two
	 * labels would run into each other ("V.5051").
	 */
	function showTick(i: number): boolean {
		const last = shown.length - 1;
		return i === 0 || i === last || (i % 4 === 0 && last - i >= 3);
	}

	function weekNumber(week: string): string {
		return String(Number(isoWeekKey(week).split('-W')[1]));
	}
</script>

<figure class="weeks">
	<figcaption class="weeks__head">
		<span class="label">{title}</span>
		{#if shown.length > 0}
			<span class="weeks__total">{n(total)} {unit} på {shown.length} veker</span>
		{/if}
	</figcaption>

	{#if shown.length === 0}
		<p class="weeks__empty">Ingen tal enno. Denne teljinga har nett starta.</p>
	{:else}
		<ol class="weeks__bars">
			{#each shown as row (row.week)}
				<li class="weeks__slot" title="Veke {weekNumber(row.week)}: {n(row.value)} {unit}">
					<span class="weeks__fill" style:--fill={(row.value / max) * 100}></span>
				</li>
			{/each}
		</ol>
		<p class="weeks__ticks" aria-hidden="true">
			{#each shown as row, i (row.week)}
				<span class="weeks__tick">{showTick(i) ? `V.${weekNumber(row.week)}` : ''}</span>
			{/each}
		</p>
		<details class="weeks__table">
			<summary>Vis som tabell</summary>
			<table>
				<thead><tr><th scope="col">Veke</th><th scope="col">{unit}</th></tr></thead>
				<tbody>
					{#each shown as row (row.week)}
						<tr><td>{weekNumber(row.week)}</td><td>{n(row.value)}</td></tr>
					{/each}
				</tbody>
			</table>
		</details>
	{/if}
</figure>

<style>
	.weeks {
		margin: 0;
		display: grid;
		gap: 0.6rem;
		align-content: start;
	}
	.weeks__head {
		display: flex;
		flex-wrap: wrap;
		justify-content: space-between;
		align-items: baseline;
		gap: 0.25rem 1rem;
	}
	.weeks__total,
	.weeks__ticks,
	.weeks__empty,
	.weeks__table {
		font-family: var(--font-mono);
		font-size: var(--step-micro);
		letter-spacing: 0.06em;
		color: var(--peach-dim);
	}
	.weeks__empty {
		margin: 0;
	}
	.weeks__bars,
	.weeks__ticks {
		display: flex;
		gap: 2px;
		margin: 0;
		padding: 0;
		list-style: none;
	}
	.weeks__slot,
	.weeks__tick {
		flex: 1 1 0;
		min-inline-size: 0;
	}
	.weeks__slot {
		display: flex;
		align-items: flex-end;
		block-size: 6rem;
		border-block-end: var(--rule) solid var(--peach-line);
	}
	.weeks__fill {
		display: block;
		inline-size: 100%;
		block-size: calc(var(--fill) * 1%);
		min-block-size: 1px;
		background: var(--peach);
		opacity: 0.72;
		border-radius: 3px 3px 0 0;
		transition: opacity var(--dur-fast) ease;
	}
	.weeks__slot:hover .weeks__fill {
		opacity: 1;
	}
	.weeks__tick {
		display: flex;
		white-space: nowrap;
		overflow: visible;
	}
	/* The last label hangs left from its bar rather than past the edge of the chart. */
	.weeks__tick:last-child {
		justify-content: flex-end;
	}
	.weeks__table summary {
		cursor: pointer;
		inline-size: fit-content;
	}
	.weeks__table table {
		margin-block-start: 0.5rem;
		border-collapse: collapse;
	}
	.weeks__table th,
	.weeks__table td {
		padding: 0.15rem 1rem 0.15rem 0;
		text-align: start;
	}
</style>
