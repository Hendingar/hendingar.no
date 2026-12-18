<script lang="ts">
	import HeartedEvents from '../../lib/components/meg/HeartedEvents.svelte';

	/*
	 * Client-rendered on purpose: what you have hearted lives in your browser and is never sent
	 * anywhere we keep (HeartedEvents carries the whole argument). /meg shows the same list.
	 */
</script>

<svelte:head>
	<title>Hjarta — hendingar.no</title>
	<!-- Nothing to index: the content is per-visitor and lives in their browser. -->
	<meta name="robots" content="noindex" />
</svelte:head>

<section class="shell hearts">
	<p class="label">Dine</p>
	<h1 class="display page-title">Hjarta</h1>
	<HeartedEvents />
</section>

<style>
	.hearts {
		padding-block: var(--section-y);
		container-type: inline-size;
	}
</style>
