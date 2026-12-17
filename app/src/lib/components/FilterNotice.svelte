<script lang="ts">
	import { loadJesus } from '../jesus.svelte.ts';

	/**
	 * One line under the menu bar, there only while a filter from /meg is hiding something.
	 *
	 * A filter that removes a whole category everywhere has to say so everywhere, or the reader who
	 * switched it off last month wonders why the Christmas services are missing. Shown by CSS from
	 * `data-jesus` on <html>, so it is right before hydration too; the effect below is what sets
	 * that attribute on a page where app.html's inline script did not run.
	 */
	$effect(() => loadJesus());
</script>

<p class="shell filter-notice">
	Kyrkjeliv er skjult · <a href="/meg">Endre</a>
</p>

<style>
	.filter-notice {
		display: none;
		margin: 0;
		padding-block: 0.6rem;
		font-family: var(--font-mono);
		font-size: 0.75rem;
		font-weight: 700;
		letter-spacing: 0.16em;
		text-transform: uppercase;
		color: var(--peach-dim);
	}
	:global(:root[data-jesus='av']) .filter-notice {
		display: block;
	}
</style>
