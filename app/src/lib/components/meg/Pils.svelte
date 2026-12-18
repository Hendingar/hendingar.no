<script lang="ts">
	import Switch from './Switch.svelte';
	import EventsByDay from '../EventsByDay.svelte';
	import { listPils } from '../../events.remote';
	import { readStorage, writeStorage } from '../../client-id.ts';

	const key = 'hendingar:pils';
	let on = $state(false);

	$effect(() => {
		on = readStorage(key) === 'på';
	});

	function toggle() {
		on = !on;
		writeStorage(key, on ? 'på' : 'av');
	}
</script>

<Switch id="pils" label="Pils" {on} onToggle={toggle}>
	Vis hendingar frå kl. 18 på stader med skjenkjeløyve på Bømlo og Stord,
	utan kino. Sjekk med arrangøren om dei serverer øl.
</Switch>

{#if on}
	<div aria-live="polite">
		{#await listPils()}
			<p>Leitar etter hendingar på stader med skjenkjeløyve …</p>
		{:then events}
			{#if events.length}
				<p>Viser opptil 60 hendingar. Sjekk programmet hos arrangøren.</p>
				<EventsByDay {events} headingLevel={3} />
			{:else}
				<p>Ingen treff med stadfesta løyve enno. Oversikta kan vere ufullstendig.</p>
			{/if}
		{:catch}
			<p>Klarte ikkje å hente hendingane. Slå Pils av og på for å prøve igjen.</p>
		{/await}
	</div>
{/if}
