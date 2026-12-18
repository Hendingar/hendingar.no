import type { CoveredMunicipality } from './coverage.ts';
import { normaliseTitle } from './similarity.ts';

/**
 * Which municipality a source's venue is in, where we know it and the source does not say.
 *
 * Most importers write `venues.municipality = null`, on purpose: what they can read is a post town
 * ("Bremnes", "Leirvik"), and a post town is not a municipality. So every room of Stord kulturhus
 * reached the site with no municipality at all — "elle melle" at Osvald Pub showed up on the
 * listing with no "· Stord" beside it, and a reader filtering on Stord never saw it.
 *
 * The house programmes do not say where their rooms are because, to them, it goes without saying.
 * This writes that down, the same way `venue-aliases.ts` writes down which building a room is in:
 * as a list, scoped to the source that writes the name, each entry with the reason we believe it.
 *
 * ## Room names two buildings share
 *
 * `Storsalen` and `Biblioteket` are written by both culture houses. They were once a single venue
 * row each — "Songlaget Stordabuen" and "Sauen Shaun" on one row, two buildings 40 km and a ferry
 * apart — and no municipality could be right for it. `venueSlugFor` in venue-aliases.ts now keys
 * each with the building its source means, so each building's row can be placed. An entry for a
 * shared name may only list sources that have an alias for it: a source without one writes the
 * plain, still-shared row, and placing that would be the old mistake again. A test enforces it.
 *
 * ## What is deliberately NOT here
 *
 * **Anything we could not place.** `Hagerupshuset` and `Ungdomshallen` are on the Stord kulturhus
 * programme, and the programme is not evidence of where a room is — the house programmes Stord
 * kyrkje too. Neither payload carries an address for them. A name we cannot verify stays null; a
 * wrong municipality is worse than none, because nothing downstream can tell it is wrong.
 *
 * Applied fill-only (`coalesce`) in two places: by the kulturhus and aktivitetforalle importers as
 * they write a venue, and by `pnpm consolidate` — which runs every night after all importers — for
 * every source, through `placedMunicipality`. A row another source already placed keeps what it
 * has.
 */
export type VenueMunicipality = {
	/** The venue name as these sources write it. Compared normalised, as in `venue-aliases.ts`. */
	name: string;
	municipality: CoveredMunicipality;
	/** The `sources.slug`s that write this name and mean this place. Never a wildcard. */
	sources: readonly string[];
	/** How we know. Written for whoever audits it. */
	evidence: string;
};

const STORD_HOUSE = ['stord-kulturhus', 'stord-aktivitetforalle'] as const;
const BOMLO_HOUSE = ['bomlo-kulturhus', 'bomlo-aktivitetforalle'] as const;

export const VENUE_MUNICIPALITIES: readonly VenueMunicipality[] = [
	{
		name: 'Storsalen',
		municipality: 'Stord',
		sources: [...STORD_HOUSE, 'stord-kino'],
		evidence: 'The main hall of Stord kulturhus, as venue-aliases.ts resolves it for these sources.'
	},
	{
		name: 'Storsalen',
		municipality: 'Bømlo',
		sources: [...BOMLO_HOUSE, 'bomlo-kino'],
		evidence: 'The main hall of Bømlo kulturhus, as venue-aliases.ts resolves it for these sources.'
	},
	{
		name: 'Biblioteket',
		municipality: 'Stord',
		sources: STORD_HOUSE,
		evidence: 'Stord bibliotek, inside Stord kulturhus — see venue-aliases.ts.'
	},
	{
		name: 'Biblioteket',
		municipality: 'Bømlo',
		sources: BOMLO_HOUSE,
		evidence: 'Bømlo folkebibliotek, inside Bømlo kulturhus — see venue-aliases.ts.'
	},
	{
		name: 'Litlesalen',
		municipality: 'Bømlo',
		sources: [...BOMLO_HOUSE, 'bomlo-kino'],
		evidence: "Bømlo kulturhus' second hall. No Stord source writes this name."
	},
	{
		name: 'Kulturhuskafeen',
		municipality: 'Bømlo',
		sources: BOMLO_HOUSE,
		evidence: 'The café of Bømlo kulturhus — its own events say so (venue-aliases.ts).'
	},
	{
		name: 'Foajéen',
		municipality: 'Bømlo',
		sources: BOMLO_HOUSE,
		evidence: 'The foyer of Bømlo kulturhus — its own events say so (venue-aliases.ts).'
	},
	{
		name: 'Stord kulturhus',
		municipality: 'Stord',
		sources: ['stord-kulturhus', 'stord-kino'],
		evidence: 'The building itself: Hamnegata 1, 5411 Stord. The fallback both programmes use.'
	},
	{
		name: 'Osvald Pub',
		municipality: 'Stord',
		sources: STORD_HOUSE,
		evidence:
			'The pub in Leirvik that Stord kulturhus programmes ("Salmar på Osvald", "elle melle"). Confirmed by the project owner.'
	},
	{
		name: 'Småsalen',
		municipality: 'Stord',
		sources: [...STORD_HOUSE, 'stord-kino'],
		evidence:
			'The small hall of Stord kulturhus — see `venue-aliases.ts`. Bømlo Kulturhus calls its second hall Litlesalen, so no Bømlo source writes this name.'
	},
	{
		name: 'Scene, Storsal',
		municipality: 'Stord',
		sources: ['stord-kulturhus'],
		evidence:
			"Stord kulturhus's main hall as its ticketing system writes it. A slug of its own, not the shared `storsalen` row."
	},
	{
		name: 'Vestibylen',
		municipality: 'Stord',
		sources: STORD_HOUSE,
		evidence: 'The foyer of Stord kulturhus — see `venue-aliases.ts`.'
	},
	{
		name: 'Symjehallen',
		municipality: 'Stord',
		sources: STORD_HOUSE,
		evidence:
			"Stord kulturhus's swimming hall, sold through the house's eBillett account. Bømlo's is written \"Bømlo Symjehall\", a different slug."
	},
	{
		name: 'Stord VGS konsertsal',
		municipality: 'Stord',
		sources: STORD_HOUSE,
		evidence: 'The concert hall at Stord vidaregåande skule in Leirvik — see `venue-aliases.ts`.'
	},
	{
		name: 'Stord kyrkje',
		municipality: 'Stord',
		sources: ['stord-kulturhus'],
		evidence: 'The parish church in Leirvik.'
	},
	{
		name: 'Leirvik bedehus',
		municipality: 'Stord',
		sources: ['stord-aktivitetforalle'],
		evidence: 'The portal gives its postnummer, 5416 Stord, on both rows that use it.'
	},
	{
		name: 'Leirvikstova',
		municipality: 'Stord',
		sources: ['stord-aktivitetforalle'],
		evidence:
			'The portal gives its address, Bandadalen 3, 5417 Stord; stord-frivilligsentral already places it in Stord.'
	},
	{
		name: 'Stord Hotell',
		municipality: 'Stord',
		sources: STORD_HOUSE,
		evidence: 'The hotel in Leirvik.'
	},
	{
		name: 'EPOS - Leirvik kai',
		municipality: 'Stord',
		sources: ['stord-kulturhus'],
		evidence: 'The quay in Leirvik, as the name says.'
	},
	{
		name: 'Shl. museum',
		municipality: 'Stord',
		sources: ['stord-kulturhus'],
		evidence: 'Sunnhordland museum, in Leirvik.'
	},

	/*
	 * Everything below was checked on 2026-12-18 against what the live site listed with no
	 * municipality — 319 of 555 upcoming events, none of which carried a Stord/Bømlo chip or
	 * appeared under either filter. "Kartverket" means the official place-name register
	 * (ws.geonorge.no/stedsnavn) or address register (ws.geonorge.no/adresser) put the name in
	 * that municipality and in no other covered one.
	 *
	 * Left out on purpose, so they stay null: Haaheim Gard (Tysnes), Bekkjarvik and Austevoll,
	 * Halsnøy Kloster (Kvinnherad), the Bergen and Sauda meeting points, "Selle (Øspedalen)" —
	 * Øspedalen is in Sveio — and anything we could not pin down: "Stongo", the Pianobar,
	 * "Skarholmen - Grindheimskogen", "Rundtur til Mælandsåto", "Fitjar Bedehus eller Vabakjen
	 * eller Westerheim".
	 */

	// The culture houses themselves, as other calendars name them.
	{
		name: 'Bømlo kulturhus',
		municipality: 'Bømlo',
		sources: [...BOMLO_HOUSE, 'riksteatret-bomlo', 'naeringsrad-bomlo'],
		evidence: 'The building itself, at Svortland.'
	},
	{
		name: 'Kulturhuset Stord',
		municipality: 'Stord',
		sources: ['riksteatret-stord'],
		evidence: "Riksteatret's name for Stord kulturhus, Hamnegata 1, 5411 Stord."
	},
	{
		name: 'Fitjar Kuturhus',
		municipality: 'Fitjar',
		sources: ['detskjer-sunnhordland'],
		evidence: 'Fitjar kulturhus, as Det skjer misspells it.'
	},

	// Bømlo sokn. Every name is a church or chapel Kartverket has in Bømlo and nowhere else near.
	...[
		'Bremnes kyrkje',
		'Moster kyrkje',
		'Bømlo kyrkje',
		'Lykling kyrkje',
		'Espevær bedhuskapell',
		'Finnås bedehus',
		'Rubbestadneset bedehus',
		'Moster amfi',
		'Vetahaugen',
		'Bømlo bu- og helsesenter'
	].map((name): VenueMunicipality => ({
		name,
		municipality: 'Bømlo',
		sources: ['bomlo-kyrkja'],
		evidence: 'A church, chapel or site of Bømlo sokn. Kartverket places the name in Bømlo.'
	})),
	{
		name: 'Bremnes kyrkje',
		municipality: 'Bømlo',
		sources: ['detskjer-sunnhordland', ...BOMLO_HOUSE],
		evidence: 'The church at Svortland, Bømlo — the same name bomlo-kyrkja writes.'
	},

	// Stord's parishes, and Fitjar's church, which the same calendar carries.
	...[
		'Stord kyrkje,Kyrkjestova Fredheim',
		'Kyrkjestova Fredheim',
		'Nysæter kyrkjelydssal,Nysæter kyrkje',
		'Nysæter dåpssakristi,Nysæter kyrkjelydssal,Nysæter kyrkje',
		'Rommetveit skule, gymsalen',
		'Huglo bedehuskapell',
		'Stord kyrkjelege fellesråd'
	].map((name): VenueMunicipality => ({
		name,
		municipality: 'Stord',
		sources: ['stord-kyrkja'],
		evidence:
			'Stord kyrkje and Fredheim in Leirvik; Nysæter, Rommetveit and Huglo are all in Stord per Kartverket.'
	})),
	{
		name: 'Fitjar kyrkje',
		municipality: 'Fitjar',
		sources: ['stord-kyrkja'],
		evidence: 'The parish church at Fitjar.'
	},

	// DNT Bømlo's walks. Named by where the walk is, not the meeting point (always Svortland skule).
	...[
		'Stangervågen, Bømlo',
		'Folderøy.',
		'Våge',
		'Svortland.',
		'Svortland Mælandsåto t/r.',
		'Lykling',
		'Kvarven bedehus.',
		'Kruneneset - Jodalsvatnet - Erevik.',
		'Gjæravågen- Ådnanes',
		'Brømsund rundtur.',
		'Aga.'
	].map((name): VenueMunicipality => ({
		name,
		municipality: 'Bømlo',
		sources: ['dnt-bomlo'],
		evidence:
			'Kartverket places the walk (or, for "Våge", its route via Lyklingefjellet) in Bømlo only.'
	})),
	...['Krakateigen.', 'Heiane', 'Litlabø', 'Barlindedalsvatnet'].map((name): VenueMunicipality => ({
		name,
		municipality: 'Stord',
		sources: ['dnt-bomlo'],
		evidence:
			'A Bømlo club walking on Stord: the event titles say "Stord kommune", and Kartverket has Litlabø and Barlindedalsvatnet in Stord.'
	})),

	// DNT Stord/Fitjar's meeting points in Leirvik.
	...[
		'Vabakkjen / Stord',
		'Vabakken / Stord',
		'Vabakkjen',
		'Vabakkjen, 5414 Stord, Norge kl. 10:00',
		'Vabakken, 5412 Stord, Norge kl.10:00 eller Miljøtunnellen kl 10.10',
		'Skjersholmane ferjekai / Stord',
		'Leirvik bedehus Borggata',
		'Leirvik Bedehus / Borggata 104 / Stord'
	].map((name): VenueMunicipality => ({
		name,
		municipality: 'Stord',
		sources: ['dnt-stord-fitjar'],
		evidence: 'A meeting point in Leirvik or at Skjersholmane — the name says Stord.'
	})),

	// Stages, pubs and halls on Stord.
	{
		name: 'ARENA',
		municipality: 'Stord',
		sources: ['ticketco-frugard', 'detskjer-sunnhordland'],
		evidence:
			'The stage of Bakeriet Frugård in Leirvik (importers/ticketco/src/instances.ts). Det skjer lists the same shows there.'
	},
	{
		name: 'Battery',
		municipality: 'Stord',
		sources: ['stord-kulturhus'],
		evidence:
			"Helsedirektoratet's serveringsløyve register has Battery in Stord (tillatelse 50823)."
	},
	{
		name: 'Dugnad',
		municipality: 'Stord',
		sources: ['stord-kulturhus'],
		evidence: "Dugnad D in Leirvik — Helsedirektoratet's register, tillatelse 50822."
	},
	{
		name: 'Gruo Pub',
		municipality: 'Stord',
		sources: ['detskjer-sunnhordland'],
		evidence: 'Its events give Sagvågsbrekko 6, which Kartverket puts in Sagvåg, Stord.'
	},
	...['Vikjoscenen', 'Torget 10, VikjoScenen', 'Torget_10, VikjoScenen'].map(
		(name): VenueMunicipality => ({
			name,
			municipality: 'Stord',
			sources: ['hoopla-mono-log', 'detskjer-sunnhordland'],
			evidence: 'Torget 10 — Kartverket has the only Torget 10 in the region in Leirvik, Stord.'
		})
	),
	{
		name: 'Horneland Bedehus',
		municipality: 'Stord',
		sources: ['detskjer-sunnhordland'],
		evidence: 'Kartverket has Horneland in Stord only.'
	},
	{
		name: 'Møllebrua / Ådlandsvatnet',
		municipality: 'Stord',
		sources: ['detskjer-sunnhordland'],
		evidence: 'Kartverket has Ådlandsvatnet in Stord only.'
	},
	{
		name: 'Stordhallen',
		municipality: 'Stord',
		sources: ['handball-stord-menn', 'handball-stord-kvinner'],
		evidence: 'The sports hall in Leirvik.'
	},
	{
		name: 'Stord Idrettspark - Nyehallen',
		municipality: 'Stord',
		sources: ['detskjer-sunnhordland'],
		evidence: 'Stord idrettspark at Vikahaugane, Leirvik.'
	},
	{
		name: 'Vikahaugane - Auditoriet Nyehallen',
		municipality: 'Stord',
		sources: ['naeringsrad-stord'],
		evidence: 'Stord idrettspark at Vikahaugane, Leirvik.'
	},
	{
		name: 'Verket, 3. etg - Vabakkjen 6, 5411 Stord',
		municipality: 'Stord',
		sources: ['naeringsrad-stord'],
		evidence: 'The address is in the name.'
	},
	...['Stord Hotell - Valhall', 'Stord Hotell - Oseberg', 'Stord Hotel - Gjøa'].map(
		(name): VenueMunicipality => ({
			name,
			municipality: 'Stord',
			sources: ['naeringsrad-stord'],
			evidence: 'Meeting rooms of Stord Hotell, in Leirvik.'
		})
	),

	// Bømlo.
	{
		name: 'Kulleseidkanalen Gjestehamn',
		municipality: 'Bømlo',
		sources: ['kulleseidkanalen'],
		evidence: 'The guest harbour on Kulleseid canal, Bømlo — on the serveringsløyve register.'
	},
	...['Husflidstovo', 'Husflidsstovo på Sakseid- Skuleplass vegen 3'].map(
		(name): VenueMunicipality => ({
			name,
			municipality: 'Bømlo',
			sources: ['husflid-bomlo'],
			evidence: "Bømlo husflidslag's house at Sakseid, which Kartverket has in Bømlo."
		})
	),
	{
		name: 'Flow Yogastudio',
		municipality: 'Bømlo',
		sources: ['bomlo-aktivitetforalle'],
		evidence: 'Its events give Hollundsdalen 49, which Kartverket puts in Bremnes, Bømlo.'
	}
];

function key(source: string, name: string): string {
	return `${source.toLowerCase()} ${normaliseTitle(name)}`;
}

const bySourceAndName = new Map<string, CoveredMunicipality>(
	VENUE_MUNICIPALITIES.flatMap((entry) =>
		entry.sources.map((source) => [key(source, entry.name), entry.municipality] as const)
	)
);

/**
 * The municipality this source's venue is in, or null when it is not listed.
 *
 * Null for an unknown source too — a human submission names its own municipality, or the verifier
 * asks it to.
 */
export function knownVenueMunicipality(
	sourceSlug: string | null,
	venueName: string | null
): CoveredMunicipality | null {
	if (!sourceSlug || !venueName) return null;
	return bySourceAndName.get(key(sourceSlug, venueName)) ?? null;
}

/**
 * Where a venue row is, judged from every source that has an event on it.
 *
 * A venue row is keyed by slug, not by source, so several calendars can share one — "ARENA" is
 * written by both Bakeriet Frugård and Det skjer. Sources with no entry for the name say nothing;
 * the ones that do must all agree. Two answers means the list itself is wrong about a shared row,
 * and placing it either way would be a guess.
 */
export function placedMunicipality(
	venueName: string,
	sourceSlugs: readonly (string | null)[]
): CoveredMunicipality | null {
	const answers = new Set(
		sourceSlugs.flatMap((slug) => knownVenueMunicipality(slug, venueName) ?? [])
	);
	const [only, ...others] = answers;
	return only && others.length === 0 ? only : null;
}
