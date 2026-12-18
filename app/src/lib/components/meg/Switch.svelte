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
		<span class="switch__control" aria-hidden="true">
			<span class="switch__rail" class:switch__rail--on={on}>
				<span class="switch__mark switch__mark--on">I</span>
				<span class="switch__mark switch__mark--off">O</span>
				<span class="switch__thumb"></span>
			</span>
			<span class="switch__state" class:switch__state--on={on}>
				{on ? 'På' : 'Av'}
			</span>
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
		flex-wrap: wrap;
		align-items: center;
		justify-self: start;
		gap: 0.45rem 0.9rem;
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
		text-align: start;
		color: var(--peach);
		cursor: pointer;
	}
	.switch:hover {
		color: var(--peach-hi);
	}

	.switch__control {
		display: inline-flex;
		align-items: center;
		gap: 0.65rem;
	}

	/*
	 * A real toggle rail instead of a two-half På/Av pill.
	 *
	 * Showing both "På" and "Av" side by side with one half inverted left readers guessing whether
	 * the lit half was the current state or the action to click — and lighting up "Av" in bright
	 * peach made "off" look turned on. Here, four redundant cues agree:
	 *   1. Position: thumb right = on, left = off.
	 *   2. Fill: solid peach rail (7.26:1 vs navy-800) = on; recessed navy-900 with dim border = off.
	 *   3. Symbol: I (on) vs O (off) exposed in the opposite half of the rail.
	 *   4. Word: only the current state ("På" or "Av") is shown beside the rail.
	 */
	.switch__rail {
		position: relative;
		display: grid;
		grid-template-columns: 1fr 1fr;
		align-items: center;
		justify-items: center;
		inline-size: 3.5rem;
		block-size: 1.75rem;
		background: var(--navy-900);
		border: 2px solid var(--peach-dim);
		transition:
			background-color var(--dur-fast) var(--ease-out),
			border-color var(--dur-fast) var(--ease-out);
	}
	.switch:hover .switch__rail {
		border-color: var(--peach);
	}

	.switch__rail--on {
		background: var(--peach);
		border-color: var(--peach);
	}
	.switch:hover .switch__rail--on {
		background: var(--peach-hi);
		border-color: var(--peach-hi);
	}

	.switch__mark {
		font-size: 0.6875rem;
		font-weight: 700;
		line-height: 1;
		letter-spacing: 0;
		transition: opacity var(--dur-fast) var(--ease-out);
	}
	.switch__mark--on {
		color: var(--navy-900);
		opacity: 0;
	}
	.switch__mark--off {
		color: var(--peach-dim);
		opacity: 1;
	}
	.switch__rail--on .switch__mark--on {
		opacity: 1;
	}
	.switch__rail--on .switch__mark--off {
		opacity: 0;
	}

	.switch__thumb {
		position: absolute;
		inset-block: 3px;
		inset-inline-start: 3px;
		inline-size: calc(50% - 3px);
		background: var(--navy-800);
		border: 2px solid var(--peach-dim);
		transition:
			transform var(--dur-fast) var(--ease-out),
			background-color var(--dur-fast) var(--ease-out),
			border-color var(--dur-fast) var(--ease-out);
	}
	.switch:hover .switch__rail:not(.switch__rail--on) .switch__thumb {
		border-color: var(--peach);
	}
	.switch__rail--on .switch__thumb {
		background: var(--navy-900);
		border-color: var(--navy-900);
		transform: translateX(100%);
	}

	.switch__state {
		min-inline-size: 2.2ch;
		color: var(--peach-dim);
	}
	.switch__state--on {
		color: var(--peach-hi);
	}

	.switch__hint {
		margin: 0;
		max-inline-size: 56ch;
		color: var(--peach-dim);
	}
	.switch__hint :global(strong) {
		color: var(--peach-hi);
		font-weight: 700;
	}
</style>
