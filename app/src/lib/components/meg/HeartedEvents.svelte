<script lang="ts">
	import EventsByDay from '../EventsByDay.svelte';
	import { heartedIds, loadHearts } from '../../hearts.svelte.ts';
	import { heartCounts, listHearted } from '../../hearts.remote';
	import type { UpcomingEvent } from '../../events.remote';

	/**
	 * The reader's own hearted events — on /hjarta, and on /meg beside the filters.
	 *
	 * This is the one page in the site that deliberately does NOT server-render its content, and the
	 * reason is the feature's whole point: what you have hearted lives in your browser and is never
	 * sent anywhere we keep. The server cannot know the list before the page loads, so there is
	 * nothing to put in the HTML — and nothing here for a crawler, which is correct.
	 *
	 * Everywhere else in this codebase, a `.loading` flag would be the wrong tool (see CLAUDE.md).
	 * Here the wait is real and unavoidable rather than an artefact of SSR, so it is stated plainly.
	 */
	let {
		dayHeadingLevel = 2,
		showBrowseLink = true
	}: { showBrowseLink?: boolean; dayHeadingLevel?: 2 | 3 } = $props();

	let ids = $state<number[]>([]);
	let loaded = $state(false);
	let events = $state<UpcomingEvent[]>([]);
	let counts = $state<Record<number, number>>({});

	$effect(() => {
		loadHearts();
		ids = heartedIds();
		loaded = true;
	});

	$effect(() => {
		if (!loaded) return;
		const wanted = ids;
		if (wanted.length === 0) {
			events = [];
			counts = {};
			return;
		}
		void (async () => {
			const [rows, hearts] = await Promise.all([listHearted(wanted), heartCounts(wanted)]);
			events = rows;
			counts = Object.fromEntries(hearts.map((h) => [h.eventId, h.hearts]));
		})();
	});

	/*
	 * Some ids may not come back: an event can be unpublished, or removed by its source. Saying so
	 * is better than quietly showing a shorter list, which reads as losing something.
	 */
	const missing = $derived(loaded ? ids.length - events.length : 0);
</script>

<!--
	`data-show-all`: what you hearted yourself stays visible even if you unchecked its area or
	category on /meg. You chose each of these by hand, and a list of your own picks with holes in
	it reads as losing them.
-->
<div data-show-all>
	{#if !loaded}
		<p class="hearts__note">Hentar dine hjarta …</p>
	{:else if ids.length === 0}
		<p class="hearts__note">
			Du har ikkje hjarta noko enno. Trykk hjartet på ei hending, så hamnar ho her.
		</p>
		{#if showBrowseLink}<p><a class="btn btn--solid" href="/hendingar">Sjå hendingar</a></p>{/if}
	{:else}
		<p class="hearts__note">
			{ids.length}
			{ids.length === 1 ? 'hending' : 'hendingar'} lagra i denne nettlesaren. Dei ligg berre her — vi
			veit ikkje kven du er, og lista følgjer deg ikkje til ein annan maskin.
		</p>
		{#if events.length > 0}
			<EventsByDay {events} headingLevel={dayHeadingLevel} hearts={counts} />
		{/if}
		{#if missing > 0}
			<p class="hearts__note">
				{missing}
				{missing === 1 ? 'hending' : 'hendingar'} du har hjarta er ikkje lenger publiserte, og blir difor
				ikkje viste.
			</p>
		{/if}
	{/if}
</div>

<style>
	.hearts__note {
		max-inline-size: 56ch;
		color: var(--peach-dim);
		margin-block-end: 1.5rem;
	}
</style>
