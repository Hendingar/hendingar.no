<script lang="ts">
	import { formatDayLabel } from '@hendingar/core/datetime';
	import EventGrid from './EventGrid.svelte';
	import type { UpcomingEvent } from '../events.remote';

	/**
	 * A day-grouped grid of events.
	 *
	 * Extracted from the landing section so /hendingar renders the same thing. It previously had a
	 * plain bulleted list with no thumbnails and no dates, which meant the page you land on after
	 * "vis fleire" looked like a different product from the one you clicked out of.
	 *
	 * `headingLevel` exists because the day headings are h3 under the landing page's h2 section but
	 * h2 under /hendingar's h1. Hardcoding either one breaks the document outline on the other page.
	 */
	let {
		events,
		headingLevel = 3,
		hearts = {},
		featureFirstDay = false
	}: {
		events: UpcomingEvent[];
		headingLevel?: 2 | 3;
		/**
		 * Heart counts by event id, fetched in bulk by the page.
		 *
		 * Passed down rather than fetched per card: a listing shows two dozen tiles, and a request
		 * each would be two dozen round trips for a number nobody scrolled to yet.
		 */
		hearts?: Record<number, number>;
		/**
		 * Give the FIRST day's tiles the leading treatment — wider cells and a calendar link.
		 *
		 * Only the front page sets it. What is on today (or, late in the evening, tomorrow) is the
		 * question that page exists to answer, and answering it in the same 4-up grid as the rest
		 * of the fortnight makes the most useful row on the site look like all the others.
		 *
		 * The first day, not "today": on a quiet Tuesday night the list opens on tomorrow, and the
		 * day a reader is looking at first is the one worth leading with either way.
		 */
		featureFirstDay?: boolean;
	} = $props();

	type Day = { date: string; label: string; events: UpcomingEvent[] };

	/**
	 * Group by calendar day, preserving the query's chronological order.
	 *
	 * A plain array rather than a Map: the grouping is local to this render and never reactive, and
	 * the rows already arrive ordered, so consecutive runs of the same date are adjacent.
	 */
	function byDay(list: UpcomingEvent[]): Day[] {
		const days: Day[] = [];
		for (const event of list) {
			const current = days.at(-1);
			if (current && current.date === event.localDate) {
				current.events.push(event);
			} else {
				days.push({
					date: event.localDate,
					label: formatDayLabel(event.localDate, event.todayLocalDate),
					events: [event]
				});
			}
		}
		return days;
	}

	const days = $derived(byDay(events));
</script>

<!--
	The date is a link to that day's own page. A reader looking at "Laurdag 17. oktober" in a
	listing wants the whole of that day — the listing only holds as many as it loaded — and
	`/kalender/<dato>` is the page that answers it. The count stays outside the link, so a screen
	reader hears the day as the link's name rather than "Laurdag 17. oktober 27".
-->
{#snippet heading(day: Day)}
	<a class="day__link" href="/kalender/{day.date}">{day.label}</a>
	<span class="day__n">{day.events.length}</span>
{/snippet}

{#each days as day, dayIndex (day.date)}
	<!-- Each day is its own labelled region, so the date is part of the document structure rather
	     than a visual grouping a screen reader cannot perceive. -->
	<section class="day" aria-labelledby={`day-${day.date}`} data-day-group>
		{#if headingLevel === 2}
			<h2 id={`day-${day.date}`} class="display day__h">
				{@render heading(day)}
			</h2>
		{:else}
			<h3 id={`day-${day.date}`} class="display day__h">
				{@render heading(day)}
			</h3>
		{/if}
		<!-- The grid itself lives in EventGrid, because /kalender/<dato> needs it without a day
		     heading of its own. -->
		<EventGrid events={day.events} {hearts} featured={featureFirstDay && dayIndex === 0} />
	</section>
{/each}

<style>
	.day + .day {
		margin-block-start: clamp(1.5rem, 3vw, 2.5rem);
	}
	.day__h {
		display: flex;
		align-items: baseline;
		gap: 0.6rem;
		font-size: clamp(1rem, 3cqw, 1.5rem);
		margin-block: 0 0.8rem;
		padding-block-end: 0.5rem;
		border-block-end: var(--rule) solid var(--peach-line);
	}
	/*
	 * The day heading sticks while you scroll its events.
	 *
	 * A consequence of the density work rather than decoration: fitting 5.6 events on a phone
	 * instead of 2.7 means a day's worth of them now runs well past the heading that names it, so
	 * "which day am I looking at" becomes the question the list stops answering. Sticky only on
	 * narrow screens, where the grid is a single column and the answer genuinely scrolls away.
	 *
	 * It needs its own background: the events pass underneath, and a transparent heading over a
	 * poster is unreadable.
	 */
	@media (width < 34rem) {
		.day__h {
			position: sticky;
			inset-block-start: 0;
			z-index: 2;
			background: var(--navy-800);
			margin-block-end: 0.55rem;
			padding-block: 0.45rem 0.4rem;
		}
	}

	.day__link {
		color: inherit;
		text-decoration: none;
	}
	.day__link:hover,
	.day__link:focus-visible {
		text-decoration: underline;
		text-decoration-thickness: var(--rule);
		text-underline-offset: 0.18em;
	}

	.day__n {
		font-family: var(--font-mono);
		font-weight: 700;
		font-size: var(--step-micro);
		letter-spacing: 0.18em;
		color: var(--peach-dim);
	}
</style>
