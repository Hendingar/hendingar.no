<script lang="ts">
	import Switch from './Switch.svelte';
	import { jesusOff, loadJesus, setJesusOff } from '../../jesus.svelte.ts';

	/** Hides church events (`kyrkjeliv`) across the site, for this browser. See jesus.svelte.ts. */
	$effect(() => loadJesus());
	const off = $derived(jesusOff());
</script>

<Switch id="jesus" label="Jesus" on={!off} onToggle={() => setJesusOff(!off)}>
	Av skjuler gudstenester og anna kyrkjeliv i alle listene. Sida til ei enkelt hending opnar
	framleis om du følgjer ei lenkje dit.
</Switch>
