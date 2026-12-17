<script lang="ts">
	// Page chrome belongs to the layout, so every route gets the same footer.
	import { FOOTER_EXTRAS, FOOTER_GROUPS } from '../content/footer.ts';
	import { MANIFEST } from '../content/landing.ts';
</script>

<footer class="shell foot">
	<hr class="rule" />
	<p class="foot__brand">
		<strong>hendingar.no</strong> — <em>hendingar</em> = arrangement på nynorsk
		<span aria-hidden="true">🇳🇴</span>
	</p>

	<div class="foot__grid">
		<!--
			The extras go first and get a sentence each. /ki and /statistikk are the pages nobody
			reaches by browsing the listing, so the footer is the one place that can say why they
			are worth a click.
		-->
		<nav class="foot__extras" aria-labelledby="foot-extras">
			<h2 id="foot-extras" class="label foot__h">{FOOTER_EXTRAS.heading}</h2>
			<ul class="foot__knask">
				{#each FOOTER_EXTRAS.links as link (link.href)}
					<li>
						<a class="foot__knask-link" href={link.href}>{link.label}</a>
						{#if link.note}<span class="foot__note">{link.note}</span>{/if}
					</li>
				{/each}
			</ul>
		</nav>

		{#each FOOTER_GROUPS as group (group.heading)}
			<nav aria-label={group.heading}>
				<h2 class="label foot__h">{group.heading}</h2>
				<ul class="foot__list">
					{#each group.links as link (link.href)}
						<li><a href={link.href}>{link.label}</a></li>
					{/each}
				</ul>
			</nav>
		{/each}
	</div>

	<!--
		The three promises and the fine print. Fine print is not a demotion: it is where a reader
		looks for exactly this, on every page rather than on one.
	-->
	<p class="label foot__fine">
		{MANIFEST.join(' · ')} · AGPL-3.0 · Tidleg utvikling · Utviklingsinfrastruktur sponsa av Nordlo
	</p>
</footer>

<style>
	.foot {
		padding-block: 2.5rem 4rem;
	}
	.foot__brand,
	.foot__h,
	.foot__fine,
	.foot ul {
		margin: 0;
	}
	.foot ul {
		padding: 0;
		list-style: none;
	}
	.foot__brand {
		margin-block-start: 1.5rem;
	}
	.foot__grid {
		display: grid;
		grid-template-columns: minmax(0, 2fr) repeat(2, minmax(0, 1fr));
		gap: 2rem var(--gutter);
		margin-block-start: 2rem;
	}
	@media (max-width: 52rem) {
		.foot__grid {
			grid-template-columns: repeat(2, minmax(0, 1fr));
		}
		.foot__extras {
			grid-column: 1 / -1;
		}
	}
	.foot__h {
		margin-block-end: 0.75rem;
	}
	.foot__knask {
		display: grid;
		grid-template-columns: repeat(auto-fit, minmax(min(100%, 15rem), 1fr));
		gap: 1rem var(--gutter);
	}
	.foot__knask li {
		display: grid;
		gap: 0.25rem;
		padding: 0.75rem 1rem;
		position: relative;
		border: 1px solid var(--peach-line);
		background: var(--peach-ghost);
	}
	.foot__knask li:hover {
		border-color: var(--peach-dim);
	}
	/* The whole card is the target, not only its title: the note is the reason to click. */
	.foot__knask-link::after {
		content: '';
		position: absolute;
		inset: 0;
	}
	.foot__knask-link {
		font-family: var(--font-display);
		font-weight: 700;
		font-size: var(--step-body);
		color: var(--peach-hi);
	}
	.foot__note {
		font-size: var(--step-micro);
		color: var(--peach-dim);
	}
	.foot__list {
		display: grid;
		gap: 0.5rem;
	}
	.foot__fine {
		margin-block-start: 2.5rem;
		line-height: 1.8;
	}
</style>
