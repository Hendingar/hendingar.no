<script lang="ts">
	import { jesusOff, loadJesus, setJesusOff } from '../../jesus.svelte.ts';

	/**
	 * The Jesus switch on /meg: hides church events (`kyrkjeliv`) across the site, for this browser.
	 *
	 * Which half is lit is drawn by CSS from `data-jesus` on <html>, not from `off` here. The inline
	 * script in app.html sets that attribute before paint, while the server-rendered markup cannot
	 * know the preference — so state-driven styling would say "på" until hydration and then jump.
	 */
	$effect(() => loadJesus());
	const off = $derived(jesusOff());
</script>

<div class="switch-row">
	<button
		type="button"
		class="switch"
		role="switch"
		aria-checked={!off}
		aria-describedby="jesus-hint"
		onclick={() => setJesusOff(!off)}
	>
		<span class="switch__name">Jesus</span>
		<span class="switch__track" aria-hidden="true">
			<span class="switch__on">På</span>
			<span class="switch__off">Av</span>
		</span>
	</button>
	<p id="jesus-hint" class="switch__hint">
		Av skjuler gudstenester og anna kyrkjeliv i alle listene. Sida til ei enkelt hending opnar
		framleis om du følgjer ei lenkje dit.
	</p>
</div>

<style>
	.switch-row {
		display: grid;
		gap: 0.5rem;
	}

	.switch {
		display: inline-flex;
		align-items: center;
		justify-self: start;
		gap: 0.9rem;
		/* A 44px-tall target. */
		min-block-size: 2.75rem;
		padding: 0;
		border: 0;
		background: none;
		font-family: var(--font-mono);
		font-size: 0.875rem;
		font-weight: 700;
		letter-spacing: 0.16em;
		text-transform: uppercase;
		color: var(--peach);
		cursor: pointer;
	}
	.switch:hover {
		color: var(--peach-hi);
	}

	.switch__track {
		display: inline-flex;
		border: var(--rule) solid var(--peach-line);
	}
	.switch__track span {
		padding: 0.35em 0.8em;
	}

	/* Lit by the attribute on <html>, which is right before hydration as well as after. */
	.switch__on {
		background: var(--peach);
		color: var(--navy-900);
	}
	:global(:root[data-jesus='av']) .switch__on {
		background: none;
		color: inherit;
	}
	:global(:root[data-jesus='av']) .switch__off {
		background: var(--peach);
		color: var(--navy-900);
	}

	.switch__hint {
		margin: 0;
		max-inline-size: 56ch;
		color: var(--peach-dim);
	}
</style>
