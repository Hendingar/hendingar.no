<script lang="ts">
	import { categoryLabel, eventCategories } from '@hendingar/core/taxonomy';
	import { eventPath } from '@hendingar/core/slug';
	import EventThumb from './EventThumb.svelte';
	import SourceIcon from './SourceIcon.svelte';
	import type { StandingOffer } from '../events.remote';

	/**
	 * A place that is open, not an event that happens.
	 *
	 * Deliberately NOT `EventTile`. That card's whole vocabulary is time — a peach clock chip, an
	 * "om 3 t" badge, a day heading above it — and none of it means anything here. Reusing it would
	 * have forced a clock onto something that has none, which is exactly how the escape room came to
	 * announce itself at 01:00 every morning for five years.
	 *
	 * What replaces the clock is the category, because that is the useful thing to know about
	 * somewhere you might go: a museum, a swimming hall, a gallery. The time is simply absent rather
	 * than filled with something true-but-useless like "opna 1. januar 2023".
	 */
	let { offer }: { offer: StandingOffer } = $props();

	const categories = $derived(eventCategories(offer.category, offer.categories));
	const marks = $derived(offer.sourceMarks ?? []);
	const shown = $derived(marks.slice(0, 3));
	const marksTitle = $derived(
		marks.length === 1
			? `Kjelde: ${marks[0]!.name}`
			: `Kjelder: ${marks.map((m) => m.name).join(', ')}`
	);

	const where = $derived(
		[offer.venueName, offer.municipality].filter(Boolean).filter((v, i, a) => a.indexOf(v) === i)
	);
</script>

<article class="card card-shell frame" data-category={categories.join(' ')}>
	<EventThumb
		id={offer.id}
		posterUrl={offer.posterUrl}
		posterSrcset={offer.posterSrcset}
		trail={offer.trail}
		title={offer.title}
		category={categories}
	/>

	<div class="card__body">
		<!--
			The category where the clock would be, outlined rather than filled.
			Filled peach is this site's mark for a fixed time; this is the opposite of one.
		-->
		<p class="card__kind">
			<span class="visually-hidden">Kategori: </span>{categories.map(categoryLabel).join(' · ')}
		</p>

		<h3 class="display display--md card__t">
			<a class="card__link card-shell__link" href={eventPath(offer.id, offer.title)}
				>{offer.title}</a
			>
		</h3>

		{#if where.length > 0}
			<p class="card__meta card-shell__meta">
				<span class="visually-hidden">Stad: </span>{where.join(', ')}
			</p>
		{/if}
	</div>

	{#if marks.length > 0}
		<span class="card__src card-shell__src" title={marksTitle}>
			{#each shown as mark (mark.name)}
				<SourceIcon src={mark.iconUrl} name={mark.name} size="1.1rem" />
			{/each}
		</span>
	{/if}
</article>

<style>
	/* The shell is `.card-shell` in brand.css, shared with EventTile. */
	.card__body {
		padding: 0.85rem 0.9rem 1rem;
		display: grid;
		gap: 0.45rem;
		align-content: start;
	}
	.card__kind {
		justify-self: start;
		margin: 0;
		font-family: var(--font-mono);
		font-size: var(--step-micro);
		font-weight: 700;
		letter-spacing: 0.14em;
		text-transform: uppercase;
		color: var(--peach);
		border: var(--rule) solid var(--peach);
		padding: 0.3em 0.55em;
	}
	.card__t {
		font-size: clamp(0.95rem, 7cqw, 1.2rem);
		margin: 0;
		hyphens: auto;
	}

	/*
	 * Below the grid's breakpoint the card becomes a row: text left, a square thumbnail right.
	 *
	 * The same treatment `EventTile` gives itself at the same width, and for a stronger reason.
	 * Poster-on-top, one of these is 400px tall on a 390×844 phone — so the four on the front page
	 * were 1600px, four times what the four event rows above them cost, for the section that is
	 * explicitly the afterthought of the page. Measured on the front page: 875px before, 430px
	 * after, and all four places are now visible in one screen instead of two.
	 *
	 * A media query rather than a container query, for the reason EventTile records: the card is
	 * FULL width on a phone and NARROW in a desktop grid column, so its own width cannot tell the
	 * two apart. 34rem is where StandingGrid actually goes multi-column.
	 */
	@media (width < 34rem) {
		.card {
			grid-template-columns: minmax(0, 1fr) 5.5rem;
			grid-template-rows: auto;
		}
		.card__body {
			grid-column: 1;
			grid-row: 1;
			padding: 0.6rem 0.7rem 0.65rem;
			gap: 0.35rem;
			align-content: center;
		}
		/* EventThumb's root carries .thumb, so this reaches past the scoping boundary the same way
		   the hover rule above already does. */
		.card > :global(.thumb) {
			grid-column: 2;
			grid-row: 1;
			inline-size: 5.5rem;
			block-size: 100%;
			aspect-ratio: auto;
			/* The rule moves from under the picture to beside it, so the row still reads as one
			   object rather than two glued together. */
			border-block-end: none;
			border-inline-start: var(--rule) solid var(--peach-line);
		}
		.card__t {
			font-size: 1.05rem;
			line-height: 1.15;
		}
		/* Over a photograph now rather than over our own navy, so the marks need their own ground
		   to stay legible against a bright picture. */
		.card__src {
			inset-block-end: 0.3rem;
			inset-inline-end: 0.3rem;
			padding: 0.15rem;
			background: color-mix(in srgb, var(--navy-900) 78%, transparent);
			opacity: 0.9;
		}
	}
</style>
