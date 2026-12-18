<script lang="ts">
	import { formatHiddenSummary } from '../content-prefs.ts';
	import { contentPrefs, loadContentPrefs } from '../content-prefs.svelte.ts';

	/**
	 * One line under the menu bar, there only while /meg is hiding an area or category.
	 *
	 * Hiding a whole area or category everywhere has to say so everywhere, or the reader who
	 * unchecked something last month wonders why Christmas services or Bømlo concerts are missing.
	 * Shown by CSS from `data-has-hidden` on <html>, so it is right before hydration too; the
	 * effect below populates the exact summary once hydrated.
	 */
	$effect(() => loadContentPrefs());
	const summary = $derived(formatHiddenSummary(contentPrefs()));
</script>

<p class="shell filter-notice">
	{summary || 'Innhald er skjult'} · <a href="/meg">Endre</a>
</p>

<style>
	.filter-notice {
		display: none;
		/* Block only: a bare `margin: 0` outranks .shell's `margin-inline: auto`, which pinned
		   this line to the viewport's edge while the masthead and page sat centred above and
		   below it. */
		margin-block: 0;
		padding-block: 0.5rem;
		font-family: var(--font-mono);
		font-size: 0.6875rem;
		font-weight: 700;
		letter-spacing: 0.14em;
		text-transform: uppercase;
		color: var(--peach-dim);
	}
	:global(:root[data-has-hidden]) .filter-notice {
		display: block;
	}
</style>
