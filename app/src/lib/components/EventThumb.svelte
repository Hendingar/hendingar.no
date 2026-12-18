<script lang="ts">
	import { brokenBeforeHydration } from '../broken-image.ts';
	/**
	 * The thumbnail.
	 *
	 * Uses the real poster when we have one — and we only ever have one when the source says the
	 * image rights are verified. As of writing, `detskjer.sunnhordland.no` returns a poster URL for
	 * every event and `imageRightsVerified: false` for all of them, so in practice every tile here
	 * is generated.
	 *
	 * That is not a placeholder-shaped apology. A generated duotone tile is deterministic (same
	 * event, same pattern, forever), costs no bytes, never 404s when a third party reorganises
	 * their CDN, and looks like the rest of the site rather than like someone else's JPEG.
	 */
	import { parseFixture } from '@hendingar/core/fixture';
	import { parseHandballMatch } from '@hendingar/core/handball';
	import VersusTile from './VersusTile.svelte';
	import HandballTile from './HandballTile.svelte';
	import { artworkAlt, artworkCredit, artworkFor } from '../church-art.ts';
	import { hasGardenSource } from '../garden-sources.ts';
	import GardenTile from './GardenTile.svelte';
	import TrailTile from './TrailTile.svelte';
	import type { Trail } from '@hendingar/core/trail';

	let {
		id,
		posterUrl = null,
		posterSrcset = null,
		title,
		category = '',
		sourceSlugs,
		sizes,
		trail = null,
		origin = ''
	}: {
		id: number;
		posterUrl?: string | null;
		/**
		 * The same poster at every size its source will serve, as an `<img srcset>` candidate list.
		 * Null for a source that offers one size — the tile then renders a plain `src`.
		 */
		posterSrcset?: string | null;
		title: string;
		/**
		 * The event's category (or categories), which decides whether there is something better than a pattern.
		 *
		 * Empty by default: a caller that does not know the category gets exactly what it got
		 * before. Nothing here fails for want of one.
		 */
		category?: string | readonly string[];
		/**
		 * The sources that reported this event, by slug.
		 *
		 * For the one or two whose events never have a picture and never will — a hagelag's
		 * activity page carries none at all — so the card can be theirs rather than a pattern.
		 * Undefined by default: a caller that does not know gets what it got before.
		 */
		sourceSlugs?: readonly string[];
		/**
		 * How wide this thumbnail is painted, when it is NOT a tile in the listing grid.
		 *
		 * `SIZES` below is measured against that grid and is right for it. A caller that paints the
		 * same component at a different width — the kurator's picks are the first — has different
		 * numbers, and passing the tile's would send a phone a file for a 5.5rem square and a
		 * desktop one for a 310px column. Wrong in both directions, and invisible until somebody
		 * looks at a blurry poster and wonders why.
		 */
		sizes?: string;
		/**
		 * A graded trip's difficulty and audiences, when the source gave them. A trip with no
		 * photo is then drawn as the mountain its grade describes rather than as a pattern.
		 * Null by default: a caller that does not know gets what it got before.
		 */
		trail?: Trail | null;
		/**
		 * Where our own static files live, for a caller drawn on somebody else's origin.
		 *
		 * Empty on the site, where `/church-art/…` resolves against us. The MCP App view runs in a
		 * chat client's frame, where a root-relative path would ask the client for the painting.
		 */
		origin?: string;
	} = $props();

	// Deterministic per event: no Math.random, so a tile never changes between server and client
	// render, and a screenshot test stays stable.
	const variant = $derived(id % 4);
	const rotation = $derived((id % 7) * 13);

	// Posters are hotlinked from the source's CDN. A third party can reorganise or remove a file at
	// any time, so a broken image must degrade to the generated tile rather than to a broken icon.
	let posterFailed = $state(false);
	const showPoster = $derived(Boolean(posterUrl) && !posterFailed);

	/**
	 * A football fixture, where the title is one.
	 *
	 * NFF's feed gives a match no picture at all, so every fixture in the listing fell through to
	 * the generated tile and a column of them was four identical duotone shapes. The two clubs are
	 * in the title and nowhere else — `parseFixture` is the rule for when that is true, and it
	 * refuses anything that is merely punctuated like one.
	 */
	const fixture = $derived(parseFixture(title));

	/*
	 * A handball match, whose title `importers/handball` writes and `parseHandballMatch` reads
	 * back. Asked before football: the two rules do not overlap, but this one is exact.
	 */
	const handball = $derived(parseHandballMatch(title));

	/**
	 * A painting, for a church notice that will never have a picture of its own.
	 *
	 * A parish calendar sends a title and a time, so every gudsteneste in the listing was the same
	 * generated tile as the one above it. The painting is public domain, named and dated on the
	 * event's own page, and chosen by the event id alone — see church-art.ts, which is also where
	 * it says out loud that the painting is not a claim about the service.
	 */
	const artwork = $derived(artworkFor(id, category, origin));
	const garden = $derived(hasGardenSource(sourceSlugs));

	/**
	 * How wide this thumbnail actually is, per breakpoint. **Measured, not guessed.**
	 *
	 * Without a `sizes`, a `srcset` of width candidates is assumed to be `100vw` and the browser
	 * takes the largest file every time — the tile is nowhere near the width of the window, so that
	 * would trade one wrong resolution for another and cost the bytes as well.
	 *
	 * The shell is `min(88rem, 100vw)` with `padding-inline: clamp(1.25rem, 4vw, 4rem)`, and
	 * EventsByDay's grid steps 1 → 2 → 3 → 4 columns at 34rem, 60rem and 80rem with
	 * `gap: clamp(0.75rem, 1.5vw, 1.25rem)`. Working the column width out at each step:
	 *
	 * | viewport | layout            | tile image | ×2 display |
	 * | -------- | ----------------- | ---------- | ---------- |
	 * | 320–543  | row, fixed 5.5rem | **88px**   | 176px      |
	 * | 544      | 2 columns         | 244px      | 488px      |
	 * | 959      | 2 columns         | **434px**  | **868px**  |
	 * | 960      | 3 columns         | 285px      | 570px      |
	 * | 1279     | 3 columns         | **379px**  | 758px      |
	 * | 1280     | 4 columns         | 280px      | 560px      |
	 * | ≥1408    | 4 columns, capped | **309px**  | 618px      |
	 *
	 * So 434 CSS pixels is the widest a card image is ever painted, anywhere — 868 device pixels on
	 * the 2× screen most phones and laptops have. Below 34rem the tile is a row with a fixed 5.5rem
	 * square, which is why a phone must NOT be sent the same file as a laptop: at 88px it needs a
	 * twentieth of the pixels.
	 *
	 * Each entry rounds slightly up (48vw against a measured 46, 30vw against 29.7) so the browser
	 * never picks a candidate too small for the slot, and covers the 3% the hover transform adds.
	 * The breakpoints are the same numbers as EventTile's and EventsByDay's media queries: if one
	 * moves, this moves.
	 */
	const SIZES = '(width < 34rem) 5.5rem, (width < 60rem) 48vw, (width < 80rem) 30vw, 310px';
</script>

{#if showPoster}
	<!--
		Named for the view transition, so tapping the card grows this poster into the one on the
		event page rather than cross-fading the whole document. `.vt-morph` and the crop rule live in
		brand.css; the id is all this component contributes.

		Only the real poster is named. The generated tile has no counterpart on the event page — that
		page renders no image at all when there is no poster — so naming it would buy an unmatched
		snapshot per card and nothing else. Unmatched is not broken (it fades like the rest of the
		page), it is simply work for no morph. A poster that 404s falls back to the generated tile
		and drops out of the transition with it, which is the honest outcome: there is no picture to
		carry across.
	-->
	<img
		class="thumb thumb-box vt-morph vt-morph--poster"
		style:--vt-name="event-poster-{id}"
		src={posterUrl}
		srcset={posterSrcset}
		sizes={posterSrcset ? (sizes ?? SIZES) : undefined}
		alt=""
		loading="lazy"
		decoding="async"
		width="400"
		height="225"
		referrerpolicy="no-referrer"
		onerror={() => (posterFailed = true)}
		{@attach brokenBeforeHydration(() => (posterFailed = true))}
	/>
{:else if handball}
	<HandballTile {id} match={handball} />
{:else if fixture}
	<VersusTile {id} {fixture} />
{:else if trail}
	<TrailTile {id} {trail} />
{:else if garden}
	<GardenTile {id} />
{:else if artwork}
	<!--
		Named in `alt`, never `alt=""`: this one is not decoration. The event's own page carries the
		maker, the year and the link; here the picture at least says what it is. A photograph under
		an attribution licence also carries its credit in `title`, so the tile is never shown
		without it — the full credit, with links, is on the event's page.
	-->
	<img
		class="thumb thumb-box"
		src={artwork.src}
		srcset={artwork.srcset}
		sizes={sizes ?? SIZES}
		alt={artworkAlt(artwork)}
		title={artworkCredit(artwork)}
		loading="lazy"
		decoding="async"
		width="400"
		height="225"
	/>
{:else}
	<div class="thumb thumb-box thumb--generated" role="img" aria-label={`Illustrasjon for ${title}`}>
		<svg viewBox="0 0 400 225" preserveAspectRatio="xMidYMid slice" aria-hidden="true">
			<defs>
				<pattern id={`t-dots-${id}`} width="9" height="9" patternUnits="userSpaceOnUse">
					<circle cx="2.2" cy="2.2" r="1.7" fill="var(--peach)" />
				</pattern>
				<radialGradient id={`t-fade-${id}`} cx="50%" cy="48%" r="66%">
					<stop offset="0%" stop-color="#fff" stop-opacity="0.95" />
					<stop offset="100%" stop-color="#fff" stop-opacity="0.05" />
				</radialGradient>
				<mask id={`t-mask-${id}`}>
					<rect width="400" height="225" fill={`url(#t-fade-${id})`} />
				</mask>
			</defs>

			<rect width="400" height="225" fill="var(--navy-900)" />
			<rect width="400" height="225" fill={`url(#t-dots-${id})`} mask={`url(#t-mask-${id})`} />

			<g
				fill="none"
				stroke="var(--peach)"
				stroke-width="2"
				transform={`rotate(${rotation} 200 112)`}
				opacity="0.75"
			>
				{#if variant === 0}
					<circle cx="200" cy="112" r="46" />
					<circle cx="200" cy="112" r="78" stroke-opacity="0.5" />
				{:else if variant === 1}
					<rect x="140" y="52" width="120" height="120" />
					<rect x="166" y="78" width="68" height="68" stroke-opacity="0.5" />
				{:else if variant === 2}
					<ellipse cx="200" cy="112" rx="104" ry="52" />
					<ellipse cx="200" cy="112" rx="52" ry="94" stroke-opacity="0.5" />
				{:else}
					<path d="M132 168 L200 56 L268 168 Z" />
					<path d="M160 152 L200 88 L240 152 Z" stroke-opacity="0.5" />
				{/if}
			</g>
		</svg>
	</div>
{/if}

<style>
	/* The box is `.thumb-box` in brand.css: 16:9, not 4:3 — a scannable strip, not a gallery. */
	.thumb {
		object-fit: cover;
	}
	.thumb--generated {
		position: relative;
	}
</style>
