<script lang="ts">
	import type { MapRow } from '../../events.remote';
	import { areaOf } from '@hendingar/core/area';
	import { contentPrefs } from '../../content-prefs.svelte.ts';
	import { eventPath } from '@hendingar/core/slug';
	import { formatEventTime } from '@hendingar/core/datetime';
	let {
		rows: all,
		category,
		area
	}: { rows: MapRow[]; category?: string; area?: string } = $props();
	// Match the explicit area/category overrides on the listing shell.
	const rows = $derived.by(() => {
		const prefs = contentPrefs();
		return all.filter((row) => {
			const region = areaOf(row.municipality)?.slug;
			return (
				(category === row.category || !prefs.hiddenCategories.some((c) => c === row.category)) &&
				(!region || area === region || !prefs.hiddenAreas.includes(region))
			);
		});
	});
	function point(row: MapRow) {
		const { lat, lon } = row;
		if (
			lat == null ||
			lon == null ||
			!Number.isFinite(lat) ||
			!Number.isFinite(lon) ||
			Math.abs(lat) > 85 ||
			Math.abs(lon) > 180 ||
			(!lat && !lon)
		)
			return null;
		return {
			row,
			x: (lon + 180) / 360,
			y: (1 - Math.asinh(Math.tan((lat * Math.PI) / 180)) / Math.PI) / 2
		};
	}
	const points = $derived(rows.flatMap((row) => point(row) ?? []));
	const missing = $derived(rows.filter((row) => !point(row)));
	let width = $state(0);
	const height = 400;
	let view = $state<{ x: number; y: number; z: number } | null>(null);
	const fit = $derived.by(() => {
		if (!points.length) return { x: 0.5, y: 0.5, z: 0 };
		const xs = points.map((p) => p.x),
			ys = points.map((p) => p.y);
		const left = Math.min(...xs),
			right = Math.max(...xs),
			top = Math.min(...ys),
			bottom = Math.max(...ys);
		const scale = Math.min(
			Math.max(1, width - 96) / (right - left),
			(height - 96) / (bottom - top)
		);
		return {
			x: (left + right) / 2,
			y: (top + bottom) / 2,
			z: Math.max(0, Math.min(15, Math.floor(Math.log2(scale / 256))))
		};
	});
	const center = $derived(view ?? fit);
	const size = $derived(256 * 2 ** center.z);
	const dx = $derived(center.x * size - width / 2),
		dy = $derived(center.y * size - height / 2);
	const tiles = $derived.by(() => {
		const result = [];
		for (let x = Math.floor(dx / 256); x * 256 < dx + width; x++) {
			for (let y = Math.floor(dy / 256); y * 256 < dy + height; y++) {
				if (x >= 0 && y >= 0 && x < size / 256 && y < size / 256)
					result.push({
						url: 'https://tile.openstreetmap.org/' + center.z + '/' + x + '/' + y + '.png',
						left: x * 256 - dx,
						top: y * 256 - dy
					});
			}
		}
		return result;
	});
	const groups = $derived.by(() => {
		const result: { left: number; top: number; events: MapRow[] }[] = [];
		for (const p of points) {
			const left = p.x * size - dx,
				top = p.y * size - dy;
			if (left < 0 || top < 0 || left > width || top > height) continue;
			const found = result.find((g) => Math.hypot(g.left - left, g.top - top) < 44);
			if (found) found.events.push(p.row);
			else result.push({ left, top, events: [p.row] });
		}
		return result;
	});
	let chosenId = $state<number | null>(null);
	const chosen = $derived(groups.find((group) => group.events.some((row) => row.id === chosenId)));
	let failed = $state(false);
	function move(x: number, y: number, z = 0) {
		view = {
			x: center.x + (x * width) / size,
			y: center.y + (y * height) / size,
			z: Math.max(0, Math.min(18, center.z + z))
		};
		chosenId = null;
	}
</script>

{#snippet entries(events: MapRow[])}
	<ul>
		{#each events as event (event.id)}
			<li>
				<a href={eventPath(event.id, event.title)}>{event.title}</a><br />{event.name ??
					event.address ??
					'Stad ikkje oppgitt'} · {formatEventTime(event.startsAt, event.zone, 'full')}
			</li>
		{/each}
	</ul>
{/snippet}
<p>
	{points.length} av {rows.length} hendingar på kartet. {#if points.length}Trykk på eit tal for å
		sjå hendingane i området.{/if}
</p>
{#if points.length}
	<div class="controls">
		<button aria-label="Zoom inn" onclick={() => move(0, 0, 1)}>+</button>
		<button aria-label="Zoom ut" onclick={() => move(0, 0, -1)}>−</button>
		<button aria-label="Vest" onclick={() => move(-0.4, 0)}>←</button>
		<button aria-label="Nord" onclick={() => move(0, -0.4)}>↑</button>
		<button aria-label="Sør" onclick={() => move(0, 0.4)}>↓</button>
		<button aria-label="Aust" onclick={() => move(0.4, 0)}>→</button>
		<button
			onclick={() => {
				view = null;
				chosenId = null;
			}}>Vis alle</button
		>
	</div>
	<div class="map" bind:clientWidth={width}>
		{#if width}
			{#each tiles as tile (tile.url)}
				<img
					src={tile.url}
					alt=""
					width="256"
					height="256"
					referrerpolicy="origin"
					style:left={tile.left + 'px'}
					style:top={tile.top + 'px'}
					onerror={() => (failed = true)}
				/>
			{/each}
			{#each groups as group (group.events[0].id)}
				<button
					class="pin"
					style:left={group.left + 'px'}
					style:top={group.top + 'px'}
					aria-label={group.events.length + ' treff ved ' + (group.events[0].name ?? 'ukjend stad')}
					onclick={() => (chosenId = group.events[0].id)}>{group.events.length}</button
				>
			{/each}
		{/if}
	</div>
	<a href="https://www.openstreetmap.org/copyright">© OpenStreetMap-bidragsytarar</a>
	{#if failed}<p role="alert">
			Kartbakgrunnen kunne ikkje lastast. Du kan framleis velja «Vis liste».
		</p>{/if}
	<div aria-live="polite">
		{#if chosen}{@render entries(chosen.events)}{/if}
	</div>
{/if}
{#if missing.length}
	<details><summary>Utan kartpunkt ({missing.length})</summary>{@render entries(missing)}</details>
{/if}

<style>
	.map {
		position: relative;
		overflow: hidden;
		height: 400px;
		background: #cadeda;
	}
	img {
		position: absolute;
		max-width: none;
	}
	.controls {
		display: flex;
		flex-wrap: wrap;
		gap: 0.3rem;
		margin: 0.6rem 0;
	}
	button {
		min-width: 42px;
		min-height: 42px;
		cursor: pointer;
		border: 1px solid currentColor;
		border-radius: 8px;
		background: #fff;
		color: #172c31;
		font-weight: 700;
	}
	.pin {
		position: absolute;
		transform: translate(-50%, -50%);
		border-radius: 50%;
		color: white;
		background: #14383e;
		border: 2px solid white;
		box-shadow: 0 1px 5px #0006;
	}
	.pin:focus,
	.pin:hover {
		background: #943816;
		z-index: 1;
	}
	details,
	li {
		margin-block: 1rem;
	}
	summary {
		cursor: pointer;
	}
</style>
