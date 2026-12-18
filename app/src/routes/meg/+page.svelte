<script lang="ts">
	import HeartedEvents from '../../lib/components/meg/HeartedEvents.svelte';
	import CountingSwitch from '../../lib/components/meg/CountingSwitch.svelte';
	import ContentPrefs from '../../lib/components/meg/ContentPrefs.svelte';
	import Pils from '../../lib/components/meg/Pils.svelte';
	import { pilsOn } from '../../lib/pils.svelte.ts';

	/**
	 * The reader's own corner, behind the person icon in the menu bar: the filters they have set,
	 * and what they have hearted.
	 *
	 * There is no account and there will not be one. Everything on this page lives in this browser's
	 * localStorage — the filters and the hearts both — so it is client-rendered, not indexed, and
	 * gone if site data is cleared. The page says so, because "Meg" otherwise suggests a profile we
	 * keep somewhere.
	 */
</script>

<svelte:head>
	<title>Meg — hendingar.no</title>
	<!-- Nothing to index: the content is per-visitor and lives in their browser. -->
	<meta name="robots" content="noindex" />
</svelte:head>

<div class="shell me">
	<p class="label">Berre i denne nettlesaren</p>
	<h1 class="display page-title">Meg</h1>
	<p class="me__lede">
		Ingen konto, ingen innlogging. Det du stiller inn her og det du har hjarta, ligg berre i denne
		nettlesaren.
	</p>

	<section class="me__section" aria-labelledby="h-innhald">
		<h2 id="h-innhald" class="me__h">Innhald</h2>
		<ContentPrefs />
		<Pils />
		<!-- The switch is remembered here; the listing reads Pils from its URL (listing-url.ts). -->
		<p>
			<a class="btn btn--solid" href={pilsOn() ? '/hendingar?pils=ja' : '/hendingar'}>
				Sjå hendingar
			</a>
		</p>
	</section>

	<section class="me__section" aria-labelledby="h-privacy">
		<h2 id="h-privacy" class="me__h">Personvern</h2>
		<CountingSwitch />
	</section>

	<section class="me__section" aria-labelledby="h-hearts">
		<h2 id="h-hearts" class="me__h">Hjarta</h2>
		<HeartedEvents showBrowseLink={false} dayHeadingLevel={3} />
	</section>
</div>

<style>
	.me {
		padding-block: var(--section-y);
		container-type: inline-size;
	}
	.me__lede {
		max-inline-size: 56ch;
		color: var(--peach-dim);
		margin-block: 0 2rem;
	}
	.me__section {
		display: grid;
		gap: 1rem;
		padding-block: 1.25rem 2rem;
		border-block-start: var(--rule) solid var(--peach-line);
	}
	.me__h {
		margin: 0;
		font-family: var(--font-display);
		font-weight: 800;
		font-stretch: 108%;
		font-size: clamp(1.25rem, 3cqw, 1.75rem);
		line-height: 1;
		text-transform: uppercase;
	}
</style>
