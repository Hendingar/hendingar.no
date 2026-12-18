<script lang="ts">
	import { WEEKDAYS_LONG, WEEKDAYS_SHORT, formatCount } from '../../content/statistikk.ts';

	/**
	 * When people come: page views by weekday and hour, on the Oslo clock, as a grid of cells whose
	 * strength is the count. One hue, light to strong — a magnitude, so a sequential ramp, never a
	 * rainbow. Every cell names its own number on hover, and the busiest slot is said in words.
	 */
	let { cells }: { cells: { dow: number; hour: number; pageViews: number }[] } = $props();

	const HOURS = Array.from({ length: 24 }, (_, h) => h);
	const lookup = $derived(new Map(cells.map((c) => [`${c.dow}-${c.hour}`, c.pageViews])));
	const max = $derived(Math.max(0, ...cells.map((c) => c.pageViews)));
	const busiest = $derived(
		cells.reduce<(typeof cells)[number] | null>(
			(best, c) => (!best || c.pageViews > best.pageViews ? c : best),
			null
		)
	);
	const value = (dow: number, hour: number) => lookup.get(`${dow}-${hour}`) ?? 0;
	const clock = (h: number) => String(h).padStart(2, '0');
</script>

<figure class="heat">
	<figcaption class="heat__head">
		<span class="label">Når folk er innom</span>
		{#if busiest && max > 0}
			<span class="heat__note">
				Travlast: {WEEKDAYS_LONG[busiest.dow - 1]} kl. {clock(busiest.hour)}–{clock(
					(busiest.hour + 1) % 24
				)}
			</span>
		{/if}
	</figcaption>

	{#if max === 0}
		<p class="heat__note">Ingen tal enno. Denne teljinga har nett starta.</p>
	{:else}
		<div class="heat__scroll">
			<div class="heat__grid" role="img" aria-label="Sidevisingar etter vekedag og klokkeslett">
				<span></span>
				{#each HOURS as h (h)}
					<span class="heat__hour" aria-hidden="true">{h % 3 === 0 ? clock(h) : ''}</span>
				{/each}
				{#each WEEKDAYS_SHORT as day, i (day)}
					<span class="heat__day" aria-hidden="true">{day}</span>
					{#each HOURS as h (h)}
						{@const v = value(i + 1, h)}
						<span
							class="heat__cell"
							style:--level={v === 0 ? 0 : 0.12 + 0.88 * (v / max)}
							title="{WEEKDAYS_LONG[i]} kl. {clock(h)}: {formatCount(v)} sidevisingar"
						></span>
					{/each}
				{/each}
			</div>
		</div>
	{/if}
</figure>

<style>
	.heat {
		margin: 0;
		display: grid;
		gap: 0.75rem;
	}
	.heat__head {
		display: flex;
		flex-wrap: wrap;
		justify-content: space-between;
		align-items: baseline;
		gap: 0.25rem 1rem;
	}
	.heat__note {
		margin: 0;
		font-family: var(--font-mono);
		font-size: var(--step-micro);
		letter-spacing: 0.06em;
		color: var(--peach-dim);
	}
	.heat__scroll {
		overflow-x: auto;
	}
	.heat__grid {
		display: grid;
		/* Columns may shrink to nothing: at 320px a cell is ~9px, and the hour labels (every third
		   column) spill into their empty neighbours, so the whole week fits with no scrolling. */
		grid-template-columns: 1.75rem repeat(24, minmax(0, 1fr));
		gap: 2px;
		font-family: var(--font-mono);
		font-size: 0.6875rem;
		color: var(--peach-dim);
	}
	.heat__hour {
		white-space: nowrap;
	}
	.heat__day {
		align-self: center;
		text-transform: uppercase;
		letter-spacing: 0.1em;
	}
	.heat__cell {
		/* Square on a phone, but capped: at desktop width a square cell is a 50px tile and the grid
		   becomes the tallest thing on the page. */
		/* A height, not `aspect-ratio`: with a cap, aspect-ratio narrows the cell instead of
		   shortening it. ~Square on a phone (4cqw is about one column), 24px at most. */
		block-size: min(1.5rem, 4cqw);
		border-radius: 2px;
		/* Mixed, not `opacity`: opacity would fade the outline too, and an empty slot still has to
		   read as a slot so the grid keeps its shape at zero. */
		background: color-mix(in srgb, var(--peach) calc(var(--level) * 100%), transparent);
		outline: var(--rule) solid var(--peach-ghost);
	}
	.heat__cell:hover {
		outline-color: var(--peach);
	}
</style>
