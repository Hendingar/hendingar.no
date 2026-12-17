<script lang="ts">
	import Switch from './Switch.svelte';
	import { countingOff, loadCounting, setCountingOff } from '../../counting.svelte.ts';

	/** Whether this browser's visits count towards /statistikk. See counting.svelte.ts. */
	$effect(() => loadCounting());
	const off = $derived(countingOff());
</script>

<Switch id="tel" label="Tel besøka mine" on={!off} onToggle={() => setCountingOff(!off)}>
	Besøka dine blir talde anonymt i <a href="/statistikk">statistikken</a>: berre tal i bøtter, aldri
	kven du er eller kva du las. Av, og denne nettlesaren blir ikkje talt i det heile.
</Switch>
