<script lang="ts">
	import { onMount } from 'svelte';
	import Switch from './Switch.svelte';
	import { loadPils, pilsOn, setPils } from '../../pils.svelte.ts';

	onMount(loadPils);
</script>

<Switch id="pils" label="Pils" on={pilsOn()} onToggle={() => setPils(!pilsOn())}>
	Vis berre hendingar frå kl. 18 med opplyst alkoholservering, 18-årsgrense eller treff i løyvelista
	for Bømlo og Stord. Kino er utelate. Sjekk med arrangøren om dei serverer øl.
</Switch>
