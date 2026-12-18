<script lang="ts">
	import { categoryLabel, eventCategories } from '@hendingar/core/taxonomy';
	import { eventPath } from '@hendingar/core/slug';
	import { formatEventClock, formatStartsIn, machineDateTime } from '@hendingar/core/datetime';
	import EventThumb from './EventThumb.svelte';
	import CinemaFrame from './CinemaFrame.svelte';
	import SourceIcon from './SourceIcon.svelte';
	import HeartButton from './HeartButton.svelte';
	import type { UpcomingEvent } from '../events.remote';
	import { isCinemaSource } from '@hendingar/core/directory';
	import type { Occurrence } from '../occurrences.ts';
	import { page } from '$app/state';
	import { surfaceOf, track } from '../analytics.ts';
	import { parseFixture } from '@hendingar/core/fixture';
	import { parseHandballMatch } from '@hendingar/core/handball';
	import { kitClass } from '../club-kits.ts';
	import TrendLine from './poppis/TrendLine.svelte';
	import type { Trend } from '../trend.ts';
	import { areaOf } from '@hendingar/core/area';
	import { filtersFromParams, listingHref, withFilter } from '../listing-url.ts';

	/**
	 * `occurrences` is every time this event runs today, the lead included.
	 *
	 * Four identical swimming posters down the page spend a screenful saying one thing, so repeats
	 * of the same event on the same day share a card and list their times. Each time is still its
	 * own event with its own page — this is presentation, not a merge.
	 */
	let {
		event,
		occurrences = [],
		hearts = 0,
		views = null,
		trend = null,
		place = null,
		featured = false
	}: {
		event: UpcomingEvent;
		occurrences?: Occurrence[];
		hearts?: number;
		/**
		 * How many browsers have opened this event, when the listing is about that.
		 *
		 * Null on every ordinary listing, and rendered only when given. A view count on the front
		 * page would be a popularity signal on a page whose job is "what is on near you soonest",
		 * and it would push every quiet event further down in the reader's mind for no reason.
		 * /poppis/vist is explicitly about the number, so there it earns its place.
		 */
		views?: number | null;
		/** Which way the count is going, and where the card stands. /poppis/vist only, like `views`. */
		trend?: Trend | null;
		place?: number | null;
		/**
		 * The tile is one of the leading day's, so it gets the room to carry an extra action.
		 *
		 * Only the front page sets it, and only for the first day it shows. The calendar link is
		 * the strongest thing a listing can offer — one tap and the event is in your week — but on
		 * every tile of a hundred-row list it is a second button competing with the title on each
		 * one. On the handful of cards a reader sees first it is an offer; everywhere else it would
		 * be furniture.
		 */
		featured?: boolean;
	} = $props();

	// More than one time to show. A single occurrence keeps the plain clock it always had.
	const repeats = $derived(occurrences.length > 1);

	/*
	 * "Pågår no" / "Om 40 min", or nothing at all.
	 *
	 * The number is computed on the server and carried on the row (see lib/starts-in.ts), never
	 * from a clock in this component — a tile that read `Date.now()` would render one answer into
	 * the server HTML and a different one at hydration, and every near-term card would flip.
	 */
	const startsIn = $derived(formatStartsIn(event.minutesUntilStart));

	/*
	 * A home match wears its club's colours on the whole card, not only on the tile — a yellow
	 * versus tile above a peach title reads as two cards glued together. See club-kits.ts.
	 */
	const kit = $derived(kitClass(parseFixture(event.title) ?? parseHandballMatch(event.title)));

	/*
	 * Three marks fit the corner; a fourth starts crowding the venue line on a narrow tile.
	 *
	 * Capping rather than wrapping keeps the corner a corner — a mark row that grows onto a second
	 * line pushes into the title, which is the one thing on the tile that must stay readable. The
	 * count says what was left out, and the tooltip still names every source.
	 */
	const marks = $derived(event.sourceMarks ?? []);
	const shown = $derived(marks.slice(0, 3));
	const overflow = $derived(marks.length - shown.length);
	/*
	 * A cinema card answers "when else is it on?", which no single screening's card can.
	 *
	 * Offered by source rather than counted: knowing whether a film has a second screening would
	 * mean a subquery on every row of every listing, for a link on a handful of them. The page it
	 * goes to says so when there is only the one.
	 *
	 * A link to the film's own programme, `/hending/<screening>/tider`, not a panel on the card.
	 * Planning a visit means comparing days, rooms and ticket links, which does not fit a
	 * thumbnail's width — the times opened inline first, and read as a list squeezed into a card.
	 */
	const cinema = $derived(marks.some((m) => isCinemaSource(m.slug)));
	/*
	 * Framed as a screen: anything a cinema reported, and any film another calendar files as
	 * `kino` — Bømlo kulturhus's films arrive through aktivitetforalle, not from a cinema source.
	 * Wider than `cinema` on purpose: the frame is about what the event is, the "alle tider" link
	 * about whether there is a programme page to send people to.
	 */
	const categories = $derived(eventCategories(event.category, event.categories));
	const film = $derived(cinema || categories.includes('kino'));

	/*
	 * Stord or Bømlo, as a chip that filters the listing to it.
	 *
	 * On /hendingar it adds to whatever is already filtered — "Kino" then "Bømlo" is Bømlo's films
	 * — and tapping the chip of the area already chosen takes it off again. Anywhere else it goes
	 * to the listing with just that area. A venue we cannot place gets no chip rather than a guess.
	 */
	const area = $derived(areaOf(event.municipality));
	const areaChosen = $derived(
		page.url.pathname === '/hendingar' && page.url.searchParams.get('kommune') === area?.slug
	);
	const areaHref = $derived.by(() => {
		if (!area) return null;
		const current =
			page.url.pathname === '/hendingar' ? filtersFromParams(page.url.searchParams) : {};
		return listingHref(withFilter(current, 'kommune', areaChosen ? null : area.slug));
	});

	const marksTitle = $derived(
		marks.length === 1
			? `Kjelde: ${marks[0]!.name}`
			: `Kjelder: ${marks.map((m) => m.name).join(', ')}`
	);
</script>

<article
	class={['tile card-shell frame', kit]}
	class:tile--featured={featured}
	data-category={categories.join(' ')}
	data-area={area?.slug}
>
	{#snippet thumb()}
		<EventThumb
			id={event.id}
			posterUrl={event.posterUrl}
			posterSrcset={event.posterSrcset}
			trail={event.trail}
			title={event.title}
			category={categories}
			sourceSlugs={(event.sourceMarks ?? []).map((m) => m.slug)}
		/>
	{/snippet}
	{#if film}
		<!-- A film is framed as a screen: letterbox, sprocket holes, a clapper — see CinemaFrame. -->
		<CinemaFrame slate={formatEventClock(event.startsAt, event.venueTimeZone)}>
			{@render thumb()}
		</CinemaFrame>
	{:else}
		{@render thumb()}
	{/if}

	<div class="tile__body">
		<p class="tile__top">
			<span class="time">
				<span class="visually-hidden">Klokka </span>
				<time datetime={machineDateTime(event.startsAt)}>
					{formatEventClock(event.startsAt, event.venueTimeZone)}
				</time>
			</span>
			<span class="label"
				><span class="visually-hidden">Kategori: </span>{categoryLabel(categories[0]!)}</span
			>
			{#if repeats}
				<span class="tile__count">{occurrences.length}&nbsp;tider</span>
			{/if}
			{#if area && areaHref}
				<a
					class="tile__area"
					class:tile__area--on={areaChosen}
					href={areaHref}
					aria-current={areaChosen ? 'true' : undefined}
					title={areaChosen ? 'Vis heile Sunnhordland' : `Vis berre hendingar i ${area.label}`}
					><span class="visually-hidden">Kommune: </span>{area.label}</a
				>
			{/if}
		</p>

		<!--
			The link is on the title, with a stretched overlay making the whole tile clickable.
			One link per tile, named by the title: wrapping the entire card would fold the time,
			category and venue into the link's accessible name, and a separate "read more" would
			give every tile the same meaningless name.
		-->
		<!--
			The name goes on the heading, not on the link inside it.

			A named element forms a stacking context. The link's stretched `::after` is what makes the
			whole tile clickable, so naming the link would bury that hit area under the heart and the
			repeat times, both of which are deliberately above it. On the heading the overlay keeps its
			containing block — a stacking context is not one — and everything with a z-index above 0
			still paints, and is still clicked, over the top.
		-->
		<h3 class="display display--md tile__t vt-morph" style:--vt-name="event-title-{event.id}">
			<a
				class="tile__link card-shell__link"
				href={eventPath(event.id, event.title)}
				onclick={() =>
					track('select_content', {
						content_type: 'event',
						event_id: event.id,
						category: event.category,
						list_name: surfaceOf(page.url.pathname)
					})}>{event.title}</a
			>
		</h3>

		{#if event.venueName}
			<p class="tile__meta card-shell__meta">
				<span class="visually-hidden">Stad: </span>{event.venueName}
			</p>
		{/if}

		<!--
			How near it is — the one thing a list ordered by time cannot say about itself.

			Every row already states WHEN it is; none of them says which is nearly here, and that is
			the fact that turns a reader into an attender. Rendered only inside the horizon
			`formatStartsIn` sets, so it stays a signal rather than a decoration on every card.

			Inside the body rather than beside it, deliberately: on a wide tile it is lifted out of
			flow onto the corner of the poster, and below 34rem — where the poster shrinks to an 88px
			square that "Pågår no" cannot fit on — it simply stays in the body and reads as a line.
			One element, both layouts, no second copy to keep in step.

			Not `aria-hidden`. "Pågår no" is the most useful thing on the tile for somebody deciding
			whether to leave the house, and hiding it would keep the urgency for sighted readers only.
		-->
		<!--
			The badge and the calendar link, in one wrapper that only exists on a phone.

			`display: contents` everywhere else, so the wide layout is laid out exactly as it was:
			`.soon` lifted onto the poster, `.tile__ics` a row of the body grid. Below 34rem the
			wrapper turns into a flex row and the two sit side by side — they were two stacked
			blocks of about 35px each, on ten cards of the leading day, which is 350px of chrome a
			phone paid to say two short things.
		-->
		{#if startsIn || featured}
			<div class="tile__act">
				{#if startsIn}
					<p class="soon" class:soon--live={(event.minutesUntilStart ?? 1) <= 0}>{startsIn}</p>
				{/if}

				<!--
					One tap from "that looks good" to it being in your week.

					The `.ics` endpoint has existed per event since the detail page was built, but it
					was reachable only by opening the event first — so the listing could interest a
					reader and then ask them to navigate before they could act on it. Above the
					stretched link overlay, like the repeat times, or the card would swallow the click.

					Named for the event rather than "Legg i kalender": on a page of these, twelve links
					with the same accessible name are twelve links a screen-reader user cannot tell
					apart.
				-->
				{#if featured}
					<a
						class="tile__ics"
						href={`${eventPath(event.id, event.title)}/kalender.ics`}
						aria-label={`Legg ${event.title} i kalenderen`}
						onclick={() =>
							track('add_to_calendar', {
								content_type: 'event',
								event_id: event.id,
								list_name: surfaceOf(page.url.pathname)
							})}
					>
						<svg viewBox="0 0 24 24" aria-hidden="true" focusable="false">
							<rect x="3.5" y="5.5" width="17" height="15" />
							<path d="M3.5 10h17M8 3.5v4M16 3.5v4M12 13v5M9.5 15.5h5" />
						</svg>
						<!--
							Two labels, one shown at a time, and neither of them is the accessible name —
							`aria-label` above already says "Legg <tittel> i kalenderen" in both layouts.
							At 390px the long label plus "Pågår no" is 236px of a 233px column, so the row
							wrapped and the pair cost 58px instead of 30. Shortening the words is what
							makes the single line fit, down to 320px.
						-->
						<span class="tile__icslong" aria-hidden="true">Legg i kalender</span>
						<span class="tile__icsshort" aria-hidden="true">Kalender</span>
					</a>
				{/if}
			</div>
		{/if}

		{#if repeats}
			<!--
				The other times, as links.

				A real list, so it is announced as one and each time is reachable — the whole point is
				that these are separate events, not decoration on one. The lead's own time appears
				here too rather than being special-cased out: a reader scanning for 18:00 should find
				it in the same place whether it happens to be first or fourth.
			-->
			<ul class="times" aria-label={`Fleire tider for ${event.title}`}>
				{#each occurrences as occurrence (occurrence.id)}
					<li>
						<a
							class="times__t"
							href={eventPath(occurrence.id, event.title)}
							aria-current={occurrence.id === event.id ? 'true' : undefined}
						>
							<time datetime={machineDateTime(occurrence.startsAt)}>
								{formatEventClock(occurrence.startsAt, occurrence.venueTimeZone)}
							</time>
						</a>
					</li>
				{/each}
			</ul>
		{/if}

		{#if cinema}
			<a class="tile__alle" href={`${eventPath(event.id, event.title)}/tider`}>Vis alle tider</a>
		{/if}

		{#if views !== null}
			<!--
				Said in words, not as a bare number. "412" beside a title could be anything — a price,
				a room, a distance — and the whole reason this line exists is that /poppis/vist is
				ordered by it.

				No singular form: "har opna denne" is the same for one as for many in nynorsk.
			-->
			<p class="tile__views">{views} har opna denne</p>
		{/if}
		{#if trend && place !== null}
			<TrendLine {trend} {place} />
		{/if}
	</div>

	<!--
		The heart sits in the top-right of the poster, opposite the source marks in the bottom-right.

		Above the tile's stretched link overlay so it can be tapped, and it stops the click itself —
		otherwise hearting an event opens it.
	-->
	<div class="tile__heart">
		<HeartButton eventId={event.id} {hearts} />
	</div>

	{#if marks.length > 0}
		<!--
			Whose calendars this came from, in the corner rather than in front of the venue.

			All of them, not just the one whose row won consolidation — "three places say this is on"
			is the most useful thing an index can tell you, and the winning row is arbitrary (the
			lowest id), so showing one mark credits whichever importer happened to run first.

			Decorative: the sources are named in full on the event's own page and on /datasamling, so
			repeating them as text on every tile would add noise to a screen reader for information a
			reader can already reach. `title` still names them all for a pointer user.
		-->
		<span class="tile__src card-shell__src" title={marksTitle}>
			{#each shown as mark (mark.name)}
				<SourceIcon src={mark.iconUrl} name={mark.name} size="1.1rem" />
			{/each}
			{#if overflow > 0}
				<span class="tile__srcmore" aria-hidden="true">+{overflow}</span>
			{/if}
		</span>
	{/if}
</article>

<style>
	/*
	 * Lifted out of the body onto the corner of the poster, where nothing else is.
	 *
	 * Absolute against `.tile` (the body is not positioned), so it costs the body no row and cannot
	 * push the title down. Below 34rem the rule is dropped and it falls back into the body's flow —
	 * see the narrow-tile block further down.
	 */
	.soon {
		position: absolute;
		inset-block-start: 0.55rem;
		inset-inline-start: 0.55rem;
		z-index: 2;
		margin: 0;
		font-family: var(--font-mono);
		font-size: var(--step-micro);
		font-weight: 700;
		letter-spacing: 0.18em;
		text-transform: uppercase;
		background: var(--peach);
		color: var(--navy-900);
		padding: 0.3em 0.55em;
	}
	/*
	 * On now reads as the inverse of about to start: outlined rather than filled.
	 *
	 * The two say different things — one is a deadline, the other an open door — and a reader
	 * scanning a grid should be able to tell them apart without reading either.
	 */
	.soon--live {
		background: var(--navy-900);
		color: var(--peach);
		box-shadow: inset 0 0 0 var(--rule) var(--peach);
	}

	/*
	 * No box of its own on a wide tile.
	 *
	 * The two children were direct rows of the body grid before this wrapper existed, and on a
	 * wide tile they should stay that way — `.soon` is absolute anyway, and giving `.tile__ics` a
	 * flex parent would change how `justify-self: start` behaves. The wrapper earns its keep only
	 * in the narrow block below, where it becomes the row.
	 */
	.tile__act {
		display: contents;
	}

	/*
	 * Above the link's stretched ::after, like the repeat times, or the card swallows the click and
	 * every calendar link opens the event instead.
	 */
	.tile__ics {
		position: relative;
		z-index: 1;
		justify-self: start;
		margin-block-start: 0.15rem;
		display: inline-flex;
		align-items: center;
		gap: 0.4rem;
		border: var(--rule) solid var(--peach-line);
		color: var(--peach-dim);
		font-family: var(--font-mono);
		font-size: var(--step-micro);
		font-weight: 700;
		letter-spacing: 0.14em;
		text-transform: uppercase;
		text-decoration: none;
		padding: 0.5em 0.75em;
		transition:
			color var(--dur-fast) ease,
			border-color var(--dur-fast) ease;
	}
	.tile__ics:hover {
		color: var(--peach);
		border-color: var(--peach);
	}
	/* The short label is the phone's; the narrow block below swaps which of the two is displayed. */
	.tile__icsshort {
		display: none;
	}
	.tile__ics svg {
		inline-size: 0.85rem;
		block-size: 0.85rem;
		fill: none;
		stroke: currentColor;
		stroke-width: 1.8;
		stroke-linecap: round;
	}

	/*
	 * Above the link's stretched ::after, like the repeat times, or the card swallows the click and
	 * the link opens this screening instead of the film's programme.
	 */
	.tile__alle {
		position: relative;
		z-index: 1;
		justify-self: start;
		margin-block-start: 0.25rem;
		font-family: var(--font-mono);
		font-size: var(--step-micro);
		font-weight: 700;
		letter-spacing: 0.14em;
		text-transform: uppercase;
		text-decoration: none;
		color: var(--peach);
		border: var(--rule) solid var(--peach);
		padding: 0.45em 0.7em;
		transition:
			background-color var(--dur-fast) ease,
			color var(--dur-fast) ease;
	}
	.tile__alle:hover {
		background: var(--peach);
		color: var(--navy-900);
	}

	/*
	 * A featured tile is wider, so its title may go one step larger.
	 *
	 * A cap, not a size: the `cqw` term still does the work, so the type tracks the column exactly
	 * as it does everywhere else and only stops climbing later. Sized against the tile's own
	 * container, never the viewport — docs/brand.md.
	 */
	.tile--featured .tile__t {
		font-size: clamp(1rem, 6.4cqw, 1.75rem);
	}

	/*
	 * The area chip, at the end of the top row. Above the stretched link overlay, like the
	 * calendar link, or the whole card would swallow the tap and open the event instead.
	 */
	.tile__area {
		position: relative;
		z-index: 1;
		margin-inline-start: auto;
		padding: 0.2em 0.55em;
		border: 1px solid var(--peach-line);
		font-family: var(--font-mono);
		font-size: var(--step-micro);
		font-weight: 700;
		letter-spacing: 0.14em;
		text-transform: uppercase;
		text-decoration: none;
		color: var(--peach);
	}
	.tile__area:hover,
	.tile__area:focus-visible {
		border-color: var(--peach);
	}
	.tile__area--on {
		background: var(--peach);
		border-color: var(--peach);
		color: var(--navy-900);
	}
	.tile__count + .tile__area {
		margin-inline-start: 0;
	}

	.tile__count {
		font-family: var(--font-mono);
		font-size: var(--step-micro);
		letter-spacing: 0.1em;
		text-transform: uppercase;
		color: var(--peach-dim);
		margin-inline-start: auto;
	}

	.times {
		list-style: none;
		margin: 0.5rem 0 0;
		padding: 0;
		display: flex;
		flex-wrap: wrap;
		gap: 0.3rem;
		/*
		 * Above the link's stretched ::after overlay, or the whole card would swallow these clicks
		 * and every time would open the first one.
		 */
		position: relative;
		z-index: 1;
	}
	.times__t {
		display: inline-block;
		font-family: var(--font-mono);
		font-size: var(--step-micro);
		letter-spacing: 0.08em;
		text-decoration: none;
		color: var(--peach);
		border: var(--rule) solid var(--peach-line);
		padding: 0.2em 0.5em;
	}
	.times__t:hover {
		border-color: var(--peach);
	}
	/* The time this card leads with, marked so the reader can tell which one they were looking at. */
	.times__t[aria-current='true'] {
		background: var(--peach);
		color: var(--navy-900);
		border-color: var(--peach);
	}

	/*
	 * The source mark sits in the bottom-right corner of the tile.
	 *
	 * Absolute, so it never pushes the venue line around or wraps a long venue name onto a second
	 * row. It sits above the link's stretched ::after overlay so its tooltip is reachable, but is
	 * `pointer-events: none` so it never steals the click the whole tile is meant to take.
	 */
	/*
	 * Opposite corner to the source marks, and above the link overlay.
	 *
	 * `pointer-events: auto` is not redundant: the mark row beside it sets `none` so it never steals
	 * the tile's click, and this one must do the exact opposite.
	 */
	.tile__heart {
		position: absolute;
		inset-block-start: 0.35rem;
		inset-inline-end: 0.35rem;
		z-index: 2;
		pointer-events: auto;
		/* Legible over a bright poster, the same problem the source mark has. */
		background: color-mix(in srgb, var(--navy-900) 68%, transparent);
		border-radius: 999px;
		backdrop-filter: blur(2px);
	}

	/* The shell — frame, stretched link, hover, focus, venue line, source marks — is `.card-shell`
	   in brand.css, shared with StandingCard. */
	.tile__srcmore {
		font-family: var(--font-mono);
		font-size: var(--step-micro);
		color: var(--peach-dim);
		line-height: 1;
	}

	.tile__body {
		padding: 0.85rem 0.9rem 1rem;
		display: grid;
		gap: 0.4rem;
		align-content: start;
	}
	.tile__top {
		display: flex;
		flex-wrap: wrap;
		align-items: center;
		gap: 0.5rem;
		margin: 0;
	}
	.time {
		font-family: var(--font-mono);
		font-size: var(--step-micro);
		font-weight: 700;
		letter-spacing: 0.2em;
		text-transform: uppercase;
		background: var(--peach);
		color: var(--navy-900);
		padding: 0.25em 0.5em;
	}
	.tile__t {
		font-size: clamp(0.9rem, 8cqw, 1.35rem);
		margin: 0;
		hyphens: auto;
	}
	/*
	 * Quieter than the venue line above it: it is the reason this card is where it is on the page,
	 * not something a reader needs in order to decide whether to go.
	 */
	.tile__views {
		margin: 0.15rem 0 0;
		font-family: var(--font-mono);
		font-size: var(--step-micro);
		/*
		 * --peach-dim, not --peach-quiet. brand.css marks quiet as "large display numerals only —
		 * 3.1:1, never body", and this is small text at body weight.
		 */
		color: var(--peach-dim);
	}
	/*
	 * The narrow layout is LAST in this stylesheet, and it has to stay last.
	 *
	 * `.tile__body` inside a media query and `.tile__body` outside it have the same specificity,
	 * so source order decides — and with the base rules below it, half of this block was dead. The
	 * phone was rendering desktop padding, a 21.6px title and a 0.4rem grid gap while the rules
	 * meant to shrink all three sat above them doing nothing. Nothing about the CSS looked wrong;
	 * the tile was simply 40px taller than the file said it was.
	 */
	/*
	 * Below the grid's first breakpoint the tile becomes a row: text left, a square thumbnail
	 * right.
	 *
	 * Measured, not guessed. The poster-on-top card is 315px tall on a 390x844 phone, so 2.7
	 * events fit on screen and finding next Friday means a lot of scrolling past pictures. As a
	 * row it is about a third of that. The poster still earns its place at wider widths, where
	 * there is room for it beside its neighbours.
	 *
	 * A media query rather than a container query, deliberately: the tile is FULL width on a phone
	 * and NARROW in a desktop grid column, so its own width says nothing about which layout it is
	 * in — a container query here fires on exactly the wrong one. 34rem matches where
	 * EventsByDay's grid actually goes multi-column.
	 */
	@media (width < 34rem) {
		/* "19:00 KYRKJELIV STORD" has to fit beside an 88px poster, or the chip drops a line. */
		.tile__top {
			gap: 0.35rem;
		}
		.tile__area {
			padding: 0.15em 0.4em;
			letter-spacing: 0.06em;
		}
		.tile {
			grid-template-columns: minmax(0, 1fr) 5.5rem;
			grid-template-rows: auto;
		}
		.tile__body {
			grid-column: 1;
			grid-row: 1;
			padding: 0.6rem 0.7rem 0.65rem;
			gap: 0.1rem;
			align-content: center;
		}
		/* EventThumb's root element carries .thumb, so this reaches past the scoping boundary the
		   same way the hover rule above already does. */
		.tile > :global(.thumb) {
			grid-column: 2;
			grid-row: 1;
			inline-size: 5.5rem;
			block-size: 100%;
			aspect-ratio: auto;
			/* The rule moves from under the poster to beside it, so the row still reads as one
			   object rather than two glued together. */
			border-block-end: none;
			border-inline-start: var(--rule) solid var(--peach-line);
		}
		.tile__t {
			font-size: 1.05rem;
			line-height: 1.15;
		}
		.tile__top {
			font-size: var(--step-micro);
		}
		.tile__meta {
			font-size: 0.8125rem;
		}
		/* Over a photograph now rather than over our own navy, so it needs its own ground to stay
		   legible — without it the mark disappears into a bright poster. */
		.tile__src {
			inset-block-end: 0.3rem;
			inset-inline-end: 0.3rem;
			padding: 0.15rem;
			background: color-mix(in srgb, var(--navy-900) 78%, transparent);
			opacity: 0.9;
		}
		/*
		 * The poster is an 88px square here, and "Pågår no" does not fit on it — at 12px with the
		 * mono tracking the words are wider than the picture. So the badge stops being an overlay
		 * and becomes a line in the body, which is the row layout's own idiom anyway.
		 */
		.soon {
			position: static;
			justify-self: start;
			margin-block-start: 0;
			padding: 0.25em 0.45em;
			letter-spacing: 0.12em;
		}
		/*
		 * One line, not two.
		 *
		 * "Pågår no" and "Legg i kalender" are both short, both quiet, and both about the same
		 * decision — and stacked they cost every card of the leading day about 35px more than the
		 * title and the venue together. Wrapping, so a long badge and the link still both fit at
		 * 320px rather than one of them being clipped.
		 */
		.tile__act {
			display: flex;
			flex-wrap: wrap;
			align-items: center;
			gap: 0.3rem;
			margin-block-start: 0.35rem;
		}
		/*
		 * Tighter tracking, because every pixel here is a line break.
		 *
		 * Measured: the pair needs 187px, and the text column is 240px at 390 and 168px at 320 — so
		 * the badge and the link share a line on a normal phone and wrap on the narrowest one. That
		 * is the wrap doing its job, not a number to chase: fitting 320 too would mean an icon with
		 * no words beside it, and a control nobody can read is not a saving.
		 */
		.tile__ics {
			margin-block-start: 0;
			padding: 0.4em 0.55em;
			letter-spacing: 0.08em;
		}
		.tile__icslong {
			display: none;
		}
		.tile__icsshort {
			display: inline;
		}
		/* A featured tile is full-width here like every other, so the larger cap has nothing to
		   earn and would only cost the row its density. */
		.tile--featured .tile__t {
			font-size: 1.05rem;
		}

		/*
		 * The exception: a match card stays on top, whole.
		 *
		 * A poster survives the 88px square — it is a photograph, and its middle is still a picture.
		 * VersusTile and HandballTile are compositions laid out edge to edge in a 400×225 box: the
		 * names at the sides, the crests and the mark between them, the goal in a corner. Cropped to
		 * a square the football card was "ORD / TBALL" and half a VS, and the entrance played
		 * almost entirely off the edges. So they carry `thumb--whole`, and a tile holding one goes
		 * back to the picture-on-top layout it has at every other width.
		 *
		 * That costs height — about 200px more per match on a 390px phone — and it is paid only by
		 * the matches. Everything else in the day stays a row.
		 */
		.tile:has(> :global(.thumb--whole)) {
			grid-template-columns: minmax(0, 1fr);
			grid-template-rows: auto 1fr;
		}
		.tile:has(> :global(.thumb--whole)) .tile__body {
			grid-row: 2;
		}
		.tile > :global(.thumb--whole) {
			grid-column: 1;
			grid-row: 1;
			inline-size: 100%;
			block-size: auto;
			aspect-ratio: 16 / 9;
			border-inline-start: none;
			border-block-end: var(--rule) solid var(--peach-line);
		}
	}
</style>
