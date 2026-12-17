<script lang="ts">
	import { formatCount, formatShare } from '../../content/statistikk.ts';

	/**
	 * A ranked list of buckets as horizontal bars: label, bar, count and share. One measure, one
	 * colour — the label names each row, so nothing here depends on telling hues apart.
	 */
	let {
		title,
		unit,
		rows,
		empty = 'Ingen tal enno.'
	}: {
		title: string;
		unit: string;
		rows: { label: string; value: number }[];
		empty?: string;
	} = $props();

	const total = $derived(rows.reduce((sum, r) => sum + r.value, 0));
	const max = $derived(Math.max(1, ...rows.map((r) => r.value)));
</script>

<figure class="bars">
	<figcaption class="label">{title}</figcaption>
	{#if total === 0}
		<p class="bars__empty">{empty}</p>
	{:else}
		<ul class="bars__list">
			{#each rows as row (row.label)}
				<li class="bars__row" title="{row.label}: {formatCount(row.value)} {unit}">
					<span class="bars__label">{row.label}</span>
					<span class="bars__track" aria-hidden="true">
						<span class="bars__fill" style:--fill={(row.value / max) * 100}></span>
					</span>
					<span class="bars__value">{formatCount(row.value)}</span>
					<span class="bars__share">{formatShare(row.value, total)}</span>
				</li>
			{/each}
		</ul>
	{/if}
</figure>

<style>
	.bars {
		margin: 0;
		display: grid;
		gap: 0.75rem;
		align-content: start;
	}
	.bars__empty {
		margin: 0;
		font-family: var(--font-mono);
		font-size: var(--step-micro);
		color: var(--peach-dim);
	}
	.bars__list {
		display: grid;
		gap: 0.55rem;
		margin: 0;
		padding: 0;
		list-style: none;
	}
	.bars__row {
		display: grid;
		grid-template-columns: minmax(7rem, 11rem) minmax(3rem, 1fr) auto 4.5rem;
		align-items: center;
		gap: 0.75rem;
		font-family: var(--font-mono);
		font-size: var(--step-micro);
	}
	.bars__label {
		overflow-wrap: anywhere;
	}
	.bars__track {
		block-size: 0.7rem;
		border: var(--rule) solid var(--peach-line);
	}
	.bars__fill {
		display: block;
		block-size: 100%;
		inline-size: calc(var(--fill) * 1%);
		min-inline-size: 2px;
		background: var(--peach);
		opacity: 0.78;
	}
	.bars__row:hover .bars__fill {
		opacity: 1;
	}
	.bars__value {
		font-weight: 700;
		text-align: end;
	}
	.bars__share {
		color: var(--peach-dim);
		text-align: end;
	}
	/* A phone: the bar goes under the label rather than squeezing the label to one word a line. */
	@media (width < 34rem) {
		.bars__row {
			grid-template-columns: 1fr auto 4.5rem;
		}
		.bars__track {
			grid-column: 1 / -1;
			grid-row: 2;
		}
	}
</style>
