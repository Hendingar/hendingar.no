<script lang="ts">
	import { categoryLabel } from '@hendingar/core/taxonomy';
	import { formatCalendarDate } from '@hendingar/core/datetime';
	import { FACETS, type Facet } from '@hendingar/core/traffic';
	import PageMeta from '../../lib/components/PageMeta.svelte';
	import BarList from '../../lib/components/statistikk/BarList.svelte';
	import HourGrid from '../../lib/components/statistikk/HourGrid.svelte';
	import WeekBars from '../../lib/components/statistikk/WeekBars.svelte';
	import { FACET_LABELS, formatCount, formatShare } from '../../lib/content/statistikk.ts';
	import { siteStatistics } from '../../lib/stats.remote';
	import { RECENT_DAYS } from '../../lib/stats.ts';
	import { siteStatus } from '../../lib/events.remote';

	/**
	 * How hendingar.no is used, for the people who keep it going.
	 *
	 * Server-rendered with top-level await, like every listing: the numbers are public, and a page
	 * that shipped "Lastar…" to a patron reading it in a feed reader would say nothing.
	 *
	 * Every figure is a sum of anonymous counters — see stats.remote.ts and the "Slik tel vi"
	 * section at the bottom, which says the same thing to the reader in plain words.
	 */
	const stats = await siteStatistics();
	const status = await siteStatus();

	const facetRows = (facet: Facet) => {
		const labels = FACET_LABELS[facet];
		const counts = new Map(stats.facets[facet].map((r) => [r.value, r.visits]));
		// Every bucket, in its own order, including the empty ones: a list that silently drops
		// "KI-assistent" at zero hides exactly the change somebody would want to watch for.
		return Object.keys(labels).map((value) => ({
			label: labels[value] ?? value,
			value: counts.get(value) ?? 0
		}));
	};
	const facets = Object.fromEntries(FACETS.map((f) => [f, facetRows(f)])) as Record<
		Facet,
		{ label: string; value: number }[]
	>;

	const returning = $derived.by(() => {
		const rows = stats.facets.return;
		const all = rows.reduce((sum, r) => sum + r.visits, 0);
		const back = rows.filter((r) => r.value !== 'first').reduce((sum, r) => sum + r.visits, 0);
		return { all, back };
	});

	const categories = stats.categories.map((c) => ({
		label: categoryLabel(c.category),
		value: c.opens
	}));
	const places = stats.places.map((p) => ({ label: p.place ?? 'Utan kommune', value: p.opens }));

	const week = (key: 'visits' | 'opens' | 'hearts') =>
		stats.weeks.map((w) => ({ week: w.week, value: w[key] }));
	const arrived = stats.weeks.map((w) => ({ week: w.week, value: w.imported + w.submitted }));
	const firstWeek = stats.weeks[0]?.week ?? null;

	const FIGURES = [
		{ value: stats.recent.visits, label: 'besøk' },
		{ value: stats.recent.pageViews, label: 'sidevisingar' },
		{ value: stats.recent.opens, label: 'opna hendingar' },
		{ value: stats.recent.hearts, label: 'hjarte' },
		{ value: stats.recent.submitted, label: 'innsende hendingar' }
	];
</script>

<PageMeta
	title="Statistikk — hendingar.no"
	description="Korleis hendingar.no blir brukt: vekst, kva folk ser på, når dei er innom og kvar dei kjem frå. Berre anonyme tal."
	path="/statistikk"
/>

<div class="shell stats">
	<p class="label">Opne tal</p>
	<h1 class="display page-title">Statistikk</h1>
	<p class="stats__lede">
		Korleis hendingar.no blir brukt, for alle som held det gåande. Alt her er teljingar i bøtter,
		aldri personar. <a href="#slik-tel-vi">Slik tel vi</a>.
	</p>

	<section class="stats__section" aria-labelledby="h-now">
		<h2 id="h-now" class="stats__h">Siste {RECENT_DAYS} dagar</h2>
		<dl class="figures">
			{#each FIGURES as f (f.label)}
				<div class="figure">
					<dt>{f.label}</dt>
					<dd class="display">{formatCount(f.value)}</dd>
				</div>
			{/each}
		</dl>
		<p class="stats__note">
			I indeksen no: <strong>{formatCount(status.upcomingCount)}</strong> hendingar framover frå
			<strong>{status.sourceCount}</strong> kjelder.
		</p>
	</section>

	<section class="stats__section" aria-labelledby="h-growth">
		<h2 id="h-growth" class="stats__h">Vekst</h2>
		<div class="grid grid--2">
			<WeekBars
				title="Besøk per veke"
				unit="besøk"
				rows={week('visits')}
				since={stats.since.traffic}
			/>
			<WeekBars
				title="Opna hendingar per veke"
				unit="opningar"
				rows={week('opens')}
				since={stats.since.opens}
			/>
			<WeekBars title="Hjarte per veke" unit="hjarte" rows={week('hearts')} since={firstWeek} />
			<WeekBars
				title="Nye hendingar i indeksen per veke"
				unit="hendingar"
				rows={arrived}
				since={firstWeek}
			/>
		</div>
		{#if stats.since.traffic}
			<p class="stats__note">
				Besøk har vore talde sidan {formatCalendarDate(stats.since.traffic).toLowerCase()}. Det som
				skjedde før det, veit vi ikkje, og vi fyller det ikkje inn.
			</p>
		{/if}
	</section>

	<section class="stats__section" aria-labelledby="h-topics">
		<h2 id="h-topics" class="stats__h">Kva folk ser på</h2>
		<div class="grid grid--2">
			<BarList title="Opna hendingar etter kategori" unit="opningar" rows={categories} />
			<BarList title="Opna hendingar etter kommune" unit="opningar" rows={places} />
		</div>
	</section>

	<section class="stats__section" aria-labelledby="h-when">
		<h2 id="h-when" class="stats__h">Når</h2>
		<HourGrid cells={stats.heat} />
		<p class="stats__note">Dei siste åtte vekene, norsk tid.</p>
	</section>

	<section class="stats__section" aria-labelledby="h-where">
		<h2 id="h-where" class="stats__h">Kvar folk kjem frå</h2>
		<div class="grid grid--3">
			<BarList title="Kom via" unit="besøk" rows={facets.referrer} />
			<BarList title="Omtrent kvar" unit="besøk" rows={facets.region} />
			<BarList title="Skjerm" unit="besøk" rows={facets.device} />
		</div>
	</section>

	<section class="stats__section" aria-labelledby="h-return">
		<h2 id="h-return" class="stats__h">Kjem dei att?</h2>
		{#if returning.all > 0}
			<p class="stats__big">
				<span class="display">{formatShare(returning.back, returning.all)}</span>
				av besøka er frå nokon som har vore her før.
			</p>
		{/if}
		<BarList title="Sist innom" unit="besøk" rows={facets.return} />
	</section>

	<section id="slik-tel-vi" class="stats__section stats__how" aria-labelledby="h-how">
		<h2 id="h-how" class="stats__h">Slik tel vi</h2>
		<ul>
			<li>
				<strong>Berre tal i bøtter.</strong> Eit besøk legg éin til «kom frå ein søkjemotor», og for seg
				éin til «på mobil». Vi lagrar aldri at det var same besøket, så tala kan ikkje setjast saman til
				ein person.
			</li>
			<li>
				<strong>Ingen identitet.</strong> Ingen IP-adresse, ingen informasjonskapslar, ingen ID, ikkje
				kva sider du las. Kvar du kjem frå blir sortert i ei av seks bøtter, og adressa blir kasta.
			</li>
			<li>
				<strong>«Kjem att» blir rekna ut i nettlesaren din.</strong> Han hugsar datoen for førre besøk
				og seier berre kor lenge sidan det var. Datoen forlèt aldri maskina di.
			</li>
			<li>
				<strong>«Omtrent kvar»</strong> kjem frå tidssona nettlesaren din er stilt til, ikkje frå IP-adressa.
			</li>
			<li>
				<strong>Du kan slå det av.</strong> På <a href="/meg">Meg</a>, under Personvern. Sender
				nettlesaren din Global Privacy Control, blir du aldri talt.
			</li>
			<li>
				<strong>Opna hendingar og hjarte</strong> er dei same tala som på
				<a href="/poppis">Poppis</a>: éin teljar per hending per dag.
			</li>
		</ul>
	</section>
</div>

<style>
	.stats {
		padding-block: var(--section-y);
		container-type: inline-size;
	}
	.stats__lede {
		max-inline-size: 60ch;
		color: var(--peach-dim);
		margin-block: 0 1.5rem;
	}
	.stats__section {
		display: grid;
		gap: 1.25rem;
		padding-block: 1.5rem 2.5rem;
		border-block-start: var(--rule) solid var(--peach-line);
	}
	.stats__h {
		margin: 0;
		font-family: var(--font-display);
		font-weight: 800;
		font-stretch: 108%;
		font-size: clamp(1.25rem, 3cqw, 1.75rem);
		line-height: 1;
		text-transform: uppercase;
	}
	.stats__note {
		margin: 0;
		max-inline-size: 68ch;
		font-family: var(--font-mono);
		font-size: var(--step-micro);
		letter-spacing: 0.06em;
		color: var(--peach-dim);
	}
	.figures {
		display: grid;
		grid-template-columns: repeat(auto-fit, minmax(min(100%, 10rem), 1fr));
		gap: 1rem;
		margin: 0;
	}
	.figure {
		display: flex;
		flex-direction: column-reverse;
		gap: 0.25rem;
		padding: 1rem;
		border: var(--rule) solid var(--peach-line);
	}
	.figure dt {
		font-family: var(--font-mono);
		font-size: var(--step-micro);
		letter-spacing: 0.12em;
		text-transform: uppercase;
		color: var(--peach-dim);
	}
	.figure dd {
		margin: 0;
		font-size: clamp(1.75rem, 6cqw, 3rem);
		line-height: 1;
	}
	.grid {
		display: grid;
		gap: 2rem clamp(1.5rem, 4cqw, 3rem);
	}
	/* 28rem so the four growth charts are two by two at the shell's widest, never three and one. */
	.grid--2 {
		grid-template-columns: repeat(auto-fit, minmax(min(100%, 28rem), 1fr));
	}
	.grid--3 {
		grid-template-columns: repeat(auto-fit, minmax(min(100%, 18rem), 1fr));
	}
	.stats__big {
		margin: 0;
		max-inline-size: 40ch;
		color: var(--peach-dim);
	}
	.stats__big .display {
		display: block;
		font-size: clamp(2.5rem, 10cqw, 5rem);
		line-height: 1;
		color: var(--peach);
	}
	.stats__how ul {
		display: grid;
		gap: 0.75rem;
		max-inline-size: 68ch;
		margin: 0;
		padding-inline-start: 1.1rem;
	}
</style>
