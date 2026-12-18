<script lang="ts">
	import { AREAS } from '@hendingar/core/area';
	import { CATEGORIES } from '@hendingar/core/taxonomy';
	import { prefCategoryLabel } from '../../content-prefs.ts';
	import {
		hasHiddenContent,
		isAreaShown,
		isCategoryShown,
		loadContentPrefs,
		setAreaShown,
		setCategoryShown,
		showAllContent
	} from '../../content-prefs.svelte.ts';

	/**
	 * Per-browser content checkboxes on /meg: areas (Stord, Bømlo) and every category from
	 * `@hendingar/core/taxonomy`. Checked means shown in listings; unchecked means hidden.
	 *
	 * Replaces the earlier single "Jesus" switch, which sat under "Filter" and invited the
	 * opposite reading ("filter on" = hide vs "switch on" = show). Checkboxes under "Vis i
	 * listene" make the polarity unambiguous — and the note below explains why, via Arne Næss.
	 */
	$effect(() => loadContentPrefs());
	const anyHidden = $derived(hasHiddenContent());
</script>

<div class="prefs">
	<p class="prefs__lede">
		Kryss av det du vil <strong>sjå</strong> i listene. Det du tek vekk haka frå, blir skjult — men dukkar
		framleis opp om du sjølv vel kategorien eller området, har hjarta hendinga, eller følgjer ei direkte
		lenkje dit.
	</p>

	<fieldset class="prefs__group">
		<legend class="prefs__legend">Område</legend>
		<div class="prefs__areas">
			{#each AREAS as area (area.slug)}
				{@const shown = isAreaShown(area.slug)}
				<label class="pref" class:pref--off={!shown}>
					<input
						class="pref__input"
						type="checkbox"
						checked={shown}
						onchange={(e) => setAreaShown(area.slug, e.currentTarget.checked)}
					/>
					<span class="pref__box" aria-hidden="true">
						{#if shown}
							<svg viewBox="0 0 12 12" width="12" height="12" focusable="false">
								<path
									d="M2 6.5 4.8 9.2 10 3"
									fill="none"
									stroke="currentColor"
									stroke-width="2.2"
									stroke-linecap="square"
									stroke-linejoin="miter"
								/>
							</svg>
						{/if}
					</span>
					<span class="pref__label">{area.label}</span>
				</label>
			{/each}
		</div>
		<p class="prefs__note">Fitjar ligg under Stord.</p>
	</fieldset>

	<fieldset class="prefs__group">
		<legend class="prefs__legend">Kategoriar</legend>
		<div class="prefs__cats">
			{#each CATEGORIES as cat (cat.slug)}
				{@const shown = isCategoryShown(cat.slug)}
				<label class="pref" class:pref--off={!shown}>
					<input
						class="pref__input"
						type="checkbox"
						checked={shown}
						onchange={(e) => setCategoryShown(cat.slug, e.currentTarget.checked)}
					/>
					<span class="pref__box" aria-hidden="true">
						{#if shown}
							<svg viewBox="0 0 12 12" width="12" height="12" focusable="false">
								<path
									d="M2 6.5 4.8 9.2 10 3"
									fill="none"
									stroke="currentColor"
									stroke-width="2.2"
									stroke-linecap="square"
									stroke-linejoin="miter"
								/>
							</svg>
						{/if}
					</span>
					<span class="pref__label">{prefCategoryLabel(cat.slug)}</span>
				</label>
			{/each}
		</div>
	</fieldset>

	{#if anyHidden}
		<div class="prefs__actions">
			<button type="button" class="prefs__reset" onclick={showAllContent}>
				Vis alt (kryss av alle)
			</button>
		</div>
	{/if}

	<aside class="semantics" aria-labelledby="prefs-semantics-h">
		<h3 id="prefs-semantics-h" class="semantics__h">Brytar, filter eller avkryssing?</h3>
		<p>
			Eit <strong>filter</strong> og ein <strong>brytar</strong> verkar stikk motsett. Eit filter
			som står <strong>på</strong>, tek vekk det det har namn etter — som eit spamfilter eller eit
			kaffifilter. Ein brytar som står <strong>på</strong>, tek med eller slår på det han har namn
			etter — som ein lysbrytar, eller ein «ta imot Jesus»-brytar.
		</p>
		<p>
			I filosofiheftet <cite>En del elementære logiske emner</cite> viser Arne Næss korleis ei
			fleirtydig utgangsformulering (<var>T</var><sub>0</sub>) skaper misforståingar når ho opnar
			for ulike tolkingar. «Jesus» under «Filter» — altså «jesusfilter» — lét seg tolke både som
			«filtrer vekk kyrkjeliv» (<var>T</var><sub>1</sub>) og «vis kyrkjeliv» (<var>T</var><sub
				>2</sub
			>). Løysinga til Næss er ei <strong>presisering</strong>: ei ny formulering som fjernar
			uønskte tolkingar utan å leggje til nye.
		</p>
		<p class="semantics__takeaway">
			<strong>Slik les du boksane:</strong> Kvar boks er ei avkryssing for kva du vil
			<strong>sjå</strong>, ikkje eit filter. <strong>Hake på</strong> tyder at hendingane blir
			viste i listene; <strong>tom boks</strong> tyder at dei er skjulte.
		</p>
	</aside>
</div>

<style>
	.prefs {
		display: grid;
		gap: 1.4rem;
	}

	.prefs__lede {
		margin: 0;
		max-inline-size: 60ch;
		color: var(--peach-dim);
	}
	.prefs__lede strong {
		color: var(--peach-hi);
		font-weight: 700;
	}

	.prefs__group {
		margin: 0;
		padding: 0;
		border: 0;
		display: grid;
		gap: 0.65rem;
	}

	.prefs__legend {
		padding: 0;
		margin-block-end: 0.2rem;
		font-family: var(--font-mono);
		font-size: var(--step-micro);
		font-weight: 700;
		letter-spacing: 0.24em;
		text-transform: uppercase;
		color: var(--peach-dim);
	}

	.prefs__areas {
		display: flex;
		flex-wrap: wrap;
		gap: 0.6rem;
	}

	.prefs__cats {
		display: grid;
		grid-template-columns: repeat(auto-fill, minmax(min(100%, 13.5rem), 1fr));
		gap: 0.55rem;
	}

	.prefs__note {
		margin: 0;
		font-family: var(--font-mono);
		font-size: var(--step-micro);
		color: var(--peach-dim);
	}

	/*
	 * Each option is a real checkbox inside a 44px-tall poster tile.
	 * Checked vs unchecked uses four redundant cues: filled peach box + navy tick vs empty hollow
	 * box, solid vs dashed frame, navy-900 vs page ground, and primary peach vs dim ink.
	 */
	.pref {
		position: relative;
		display: inline-flex;
		align-items: center;
		gap: 0.7rem;
		min-block-size: 2.75rem;
		padding: 0.55rem 0.85rem;
		background: var(--navy-900);
		border: var(--rule) solid var(--peach-line);
		font-family: var(--font-mono);
		font-size: 0.8125rem;
		font-weight: 700;
		letter-spacing: 0.08em;
		color: var(--peach);
		cursor: pointer;
		user-select: none;
		transition:
			background-color var(--dur-fast) var(--ease-out),
			border-color var(--dur-fast) var(--ease-out),
			color var(--dur-fast) var(--ease-out);
	}
	.pref:hover {
		border-color: var(--peach);
		color: var(--peach-hi);
	}
	.pref:has(.pref__input:focus-visible) {
		outline: var(--rule-fat) solid var(--peach-hi);
		outline-offset: 2px;
	}

	.pref--off {
		background: transparent;
		border-style: dashed;
		color: var(--peach-dim);
	}

	.pref__input {
		position: absolute;
		inset: 0;
		inline-size: 100%;
		block-size: 100%;
		margin: 0;
		opacity: 0;
		cursor: pointer;
	}

	.pref__box {
		display: grid;
		place-items: center;
		flex: none;
		inline-size: 1.25rem;
		block-size: 1.25rem;
		background: var(--peach);
		border: 2px solid var(--peach);
		color: var(--navy-900);
		transition:
			background-color var(--dur-fast) var(--ease-out),
			border-color var(--dur-fast) var(--ease-out);
	}
	.pref--off .pref__box {
		background: var(--navy-900);
		border-color: var(--peach-dim);
	}
	.pref:hover .pref__box {
		border-color: var(--peach-hi);
	}

	.pref__label {
		overflow-wrap: anywhere;
	}

	.prefs__actions {
		display: flex;
		flex-wrap: wrap;
	}

	.prefs__reset {
		min-block-size: 2.75rem;
		padding: 0.55rem 1rem;
		background: none;
		border: var(--rule) solid var(--peach);
		font-family: var(--font-mono);
		font-size: var(--step-micro);
		font-weight: 700;
		letter-spacing: 0.16em;
		text-transform: uppercase;
		color: var(--peach);
		cursor: pointer;
	}
	.prefs__reset:hover {
		background: var(--peach);
		color: var(--navy-900);
	}

	.semantics {
		max-inline-size: 62ch;
		padding: 0.95rem 1.15rem;
		background: var(--navy-900);
		border: var(--rule) solid var(--peach-line);
		border-inline-start: var(--rule-fat) solid var(--peach);
		font-family: var(--font-mono);
		font-size: var(--step-micro);
		line-height: 1.6;
		color: var(--peach-dim);
	}

	.semantics__h {
		margin: 0 0 0.5rem;
		font-size: var(--step-micro);
		font-weight: 700;
		letter-spacing: 0.2em;
		text-transform: uppercase;
		color: var(--peach);
	}

	.semantics p {
		margin: 0;
	}
	.semantics p + p {
		margin-block-start: 0.65rem;
	}

	.semantics strong {
		color: var(--peach-hi);
		font-weight: 700;
	}

	.semantics cite {
		font-style: italic;
		color: var(--peach);
	}

	.semantics var {
		font-style: italic;
	}

	.semantics sub {
		font-size: 0.75em;
		line-height: 0;
	}

	.semantics__takeaway {
		padding-block-start: 0.65rem;
		border-block-start: var(--rule) solid var(--peach-line);
		color: var(--peach);
	}
</style>
