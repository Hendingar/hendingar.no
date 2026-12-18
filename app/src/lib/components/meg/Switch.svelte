<script lang="ts">
	import type { Snippet } from 'svelte';

	/**
	 * One on/off setting on /meg: a labelled switch and a sentence saying what it does.
	 *
	 * Every setting there is per-browser, read from localStorage after hydration, so the server
	 * renders the default and the switch settles a moment later. On /meg that is acceptable —
	 * the page's own content is client-rendered for the same reason.
	 */
	let {
		id,
		label,
		on,
		onToggle,
		children
	}: {
		id: string;
		label: string;
		on: boolean;
		onToggle: () => void;
		/** The explanation under the switch. */
		children: Snippet;
	} = $props();
</script>

<div class="switch-row">
	<button
		type="button"
		class="switch"
		role="switch"
		aria-checked={on}
		aria-describedby="{id}-hint"
		onclick={onToggle}
	>
		<span class="switch__name">{label}</span>
		<span class="switch__track" aria-hidden="true">
			<span class:switch__lit={on}>På</span>
			<span class:switch__lit={!on}>Av</span>
		</span>
	</button>
	<p id="{id}-hint" class="switch__hint">{@render children()}</p>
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
	.switch__track .switch__lit {
		background: var(--peach);
		color: var(--navy-900);
	}

	.switch__hint {
		margin: 0;
		max-inline-size: 56ch;
		color: var(--peach-dim);
	}
</style>
