import { normaliseTitle } from './similarity.ts';
import { slugifyVenue } from './slug.ts';

/**
 * What a source calls a place, and what the place is.
 *
 * Consolidation corroborates a generic title with the venue, and that only works while two sources
 * describing one place write something recognisably alike. They do not. A venue's own programme
 * names the **room**; everybody else names the **building**:
 *
 *   Riksteatret: Apestjernen   detskjer-sunnhordland  "Stord kulturhus"   26 Oct 18:00
 *   Riksteatret: Apestjernen   stord-kulturhus        "Storsalen"         26 Oct 18:00
 *
 * Same show, same minute, two calendars — and `Storsalen` shares not one letter with
 * `Stord kulturhus`, so no string rule can join them. Measured on the live database (788 events,
 * 22 sources): four venue rows are the same building, `Storsalen` (50 events),
 * `Stord kulturhus` (25), `Scene, Storsal` (2) and `Biblioteket Stord Kulturhus` (1), and none of
 * the four is geocoded, so geography cannot corroborate anything either. The only honest thing
 * left is to write down what we know.
 *
 * ## Why every entry names a source
 *
 * Because a room name is not unique, and the database proves it rather than merely suggesting it.
 * `Storsalen` is one `venues` row carrying events from **two** sources — `stord-kulturhus`, where
 * it is the main hall of Stord kulturhus, and `bomlo-aktivitetforalle`, where it is the main hall
 * of Bømlo Kulturhus, a different building in a different municipality. A list keyed on the name
 * alone would state that Bømlo's main hall is in Stord, and the next Riksteatret tour that plays
 * both halls the same evening would have one of the two performances quietly deleted.
 *
 * Keyed on `(source, name)` there is no such claim: it says only what *this* calendar means by
 * that word, which is the thing we can actually check.
 *
 * ## Why a list, and what it costs
 *
 * A list has to be maintained, and when a source invents a room name nobody has written down the
 * failure is silent — the event simply appears twice, which is the bug we started with. That is
 * the honest trade, and it is the right way round: the alternative (guessing that unlike names are
 * the same place) fails by *hiding* an event, and a hidden event is a worse product than a
 * repeated one. To keep the gap audible rather than silent, `pnpm consolidate` ends by printing
 * every venue pair that refused an otherwise-matching title, commonest first — see
 * `scripts/consolidate.ts`. Two churches on that report are correct and should stay; a hall and
 * the building it stands in want an entry adding here.
 *
 * Every entry below was verified against the live database — either the same title at the same
 * minute already merges under the other name, or the event's own description says which building
 * it is in. Nothing here is inferred from a name alone.
 */
export type VenueAlias = {
	/** The `sources.slug` that writes this name. Never a wildcard — see above. */
	source: string;
	/** The venue name as that source writes it. Compared normalised, so case and punctuation vary freely. */
	name: string;
	/**
	 * The place it actually is, written the way the *other* sources write it.
	 *
	 * A plain name rather than an id, so it flows straight into the same venue comparison every
	 * unaliased row goes through: `Storsalen` becomes `Stord kulturhus` and then still has to score
	 * against `Stord Kulturhus` on its merits. Resolution supplies knowledge, it does not bypass
	 * the check.
	 */
	place: string;
	/** How we know. Written for whoever audits a merge, not for us. */
	evidence: string;
};

export const VENUE_ALIASES: readonly VenueAlias[] = [
	/*
	 * Stord kulturhus — the house's own programme names its halls.
	 *
	 * Eight groups already merge across `Storsalen` and `Stord kulturhus` today, but only because
	 * those titles happen to run to four words or more and are therefore believed without the
	 * venue. The short ones — "Riksteatret: Apestjernen", "Grand Kiev: Svanesjøen" — are the ones
	 * that fall through, which is the whole defect.
	 */
	{
		source: 'stord-kulturhus',
		name: 'Storsalen',
		place: 'Stord kulturhus',
		evidence:
			'"Claus Sellevoll - Heim til meg", "Flåklypa Grand Prix in Concert" and six more already merge across Storsalen and Stord kulturhus on a distinctive title alone.'
	},
	{
		source: 'stord-kulturhus',
		name: 'Scene, Storsal',
		place: 'Stord kulturhus',
		evidence: 'The same hall as Storsalen, written by the ticketing system rather than the site.'
	},
	{
		source: 'stord-kulturhus',
		name: 'Småsalen',
		place: 'Stord kulturhus',
		evidence: 'The small hall, paired with Storsalen in the house programme.'
	},
	{
		source: 'stord-kulturhus',
		name: 'Vestibylen',
		place: 'Stord kulturhus',
		evidence: 'The foyer of the same building.'
	},
	{
		source: 'stord-kulturhus',
		/*
		 * The library is inside Stord kulturhus, but it resolves to `Stord bibliotek` and not to the
		 * building. That is deliberate: `detskjer-sunnhordland` lists exactly the same story hours
		 * as "Stord bibliotek", and five groups — "Lytt & prat - ei sosial lesestund" among them —
		 * already merge that pair on a distinctive title. Resolving to the building instead would
		 * score 0.33 against "Stord bibliotek" and merge nothing, while inviting a story hour to be
		 * confused with a concert in Storsalen.
		 */
		name: 'Biblioteket',
		place: 'Stord bibliotek',
		evidence:
			'Five groups already merge Biblioteket with Stord bibliotek; the unmerged remainder is the same weekly programme (Musikkleik, Bok & bolle, Språkkafé, Lesesona) at the identical minute.'
	},
	{
		source: 'detskjer-sunnhordland',
		name: 'Biblioteket Stord Kulturhus',
		place: 'Stord bibliotek',
		evidence:
			'The library named by the building it sits in. Without this it scores 0.67 against "Stord kulturhus" and could corroborate a story hour against a concert.'
	},
	{
		source: 'stord-kulturhus',
		name: 'Stord VGS konsertsal',
		place: 'Stord vidaregåande skule',
		evidence:
			'"Ulven (og geitekillingane)" 16 Oct 18:00 here is "Ulven (og geitekillingene)" at "Stord vidaregåande skule" in detskjer-sunnhordland at the same minute.'
	},
	{
		source: 'bomlo-aktivitetforalle',
		name: 'Stord VGS',
		place: 'Stord vidaregåande skule',
		evidence: 'The same school, abbreviated.'
	},
	{
		source: 'falturiltu',
		name: 'Stord VGS konsertsalen',
		place: 'Stord vidaregåande skule',
		evidence:
			'The concert hall stord-kulturhus writes as "Stord VGS konsertsal"; Falturiltu\'s litterær lunsj there is the school\'s own event.'
	},

	/*
	 * Bømlo Kulturhus — the municipal activity calendar names its rooms the same way, and reuses
	 * two of the same words. This is the pair that makes source scoping non-negotiable.
	 */
	{
		source: 'bomlo-aktivitetforalle',
		name: 'Storsalen',
		place: 'Bømlo Kulturhus',
		evidence:
			'"Teater Vestland: Gubben og katten og nissemaskina" 9 Dec 18:00 in Storsalen is the same performance fjordnorway-sunnhordland lists at "Bømlo Kulturhus"; the two already merge on the distinctive title.'
	},
	{
		source: 'bomlo-aktivitetforalle',
		name: 'Litlesalen',
		place: 'Bømlo Kulturhus',
		evidence: 'The second cinema hall, running the same film programme as Storsalen.'
	},
	{
		source: 'bomlo-aktivitetforalle',
		name: 'Kulturhuskafeen',
		place: 'Bømlo Kulturhus',
		evidence:
			'Its own events say so: "Velkomen til ei stemningsfull konsert- og pubkveld i Kulturhuskafeen!"'
	},
	{
		source: 'bomlo-aktivitetforalle',
		name: 'Foajéen',
		place: 'Bømlo Kulturhus',
		evidence: 'Its own events say so: "musikalsk pubkveld i foajéen i Bømlo kulturhus".'
	},

	/*
	 * Bømlo kulturhus — the house's own programme, which we now collect directly.
	 *
	 * The same four rooms as the municipal calendar above, because they are the same four rooms.
	 * Both calendars carry the culture house's programme and **both write the room name**, so the
	 * two agreed perfectly before either was listed here.
	 *
	 * Which is the trap this block is really about: an alias on *one* of two sources that already
	 * agree turns a match into a mismatch. With only the `bomlo-aktivitetforalle` entries above,
	 * one side of every pair resolved to `Bømlo Kulturhus` while the other stayed `Storsalen`, and
	 * `venueSimilarity` between those two is 0 — so a title the pair had already matched on was
	 * refused on venue. Measured over 656 upcoming events: 71 groups without these four entries,
	 * 84 with them. Thirteen of this venue's 28 events were about to be published twice.
	 *
	 * `Bremnes kyrkje` is deliberately not here. The house programmes a concert in the church and
	 * writes the church's name, and folding that onto the culture house would put an event in a
	 * building it is not in — the mirror of the mistake this file prevents, and the reason every
	 * entry is a name and not a rule. It needs no entry to merge, for the reason above: the
	 * municipal calendar writes the same words and neither side is aliased.
	 *
	 * Not fixed here, and not this file's problem: the four Riksteatret tours in Storsalen still
	 * arrive twice. `riksteatret-bomlo` lists them as "Apestjernen" against this source's
	 * "Riksteatret: Apestjernen", which scores 0.50–0.67 on title and so never reaches the venue
	 * comparison at all — the threshold is 0.7. A venue alias cannot help a pair refused a step
	 * earlier.
	 */
	/*
	 * Bømlo kino — the house's film programme, collected on its own page. The films play in the
	 * same two halls, and the municipal calendar mirrors them from eBillett under the same ticket
	 * id, so without these the pair is refused on venue exactly as described above.
	 */
	{
		source: 'bomlo-kino',
		name: 'Litlesalen',
		place: 'Bømlo Kulturhus',
		evidence:
			'"Harila - Nådeløse fjell" 14 Oct 16:30Z is eBillett 45255 in both: bomlo-aktivitetforalle\'s event_external_id and this source\'s ticket e-1210000045255, both in Litlesalen.'
	},
	{
		source: 'bomlo-kino',
		name: 'Storsalen',
		place: 'Bømlo Kulturhus',
		evidence:
			'The main hall, where the larger screenings run; bomlo-aktivitetforalle mirrors them from the same eBillett ids (e.g. 45233, 5 Nov 18:30).'
	},
	{
		source: 'bomlo-kulturhus',
		name: 'Storsalen',
		place: 'Bømlo Kulturhus',
		evidence:
			'Eight titles land at the same instant as bomlo-aktivitetforalle in the same room, e.g. "Bømlakonferansen 2026" 17 Sep 08:00Z; they merge only when both sides resolve to the building.'
	},
	{
		source: 'bomlo-kulturhus',
		name: 'Litlesalen',
		place: 'Bømlo Kulturhus',
		evidence:
			'"Pårørandekonferansen 2026" 2 Oct 08:00Z is the same row bomlo-aktivitetforalle lists in Litlesalen.'
	},
	{
		source: 'bomlo-kulturhus',
		name: 'Kulturhuskafeen',
		place: 'Bømlo Kulturhus',
		evidence:
			'"TorsdagsQuiz" 10 Sep 17:00Z and "Pubkveld: Åsmund Nesse Trio" 18 Sep 19:00Z are the same rows bomlo-aktivitetforalle lists in Kulturhuskafeen.'
	},
	{
		source: 'bomlo-kulturhus',
		name: 'Foajéen',
		place: 'Bømlo Kulturhus',
		evidence:
			'"Pubkveld med Bømlo kormix" 24 Oct 17:00Z is the same row bomlo-aktivitetforalle lists in Foajéen.'
	},

	/*
	 * Stord's municipal activity calendar — the same platform as Bømlo's, and like Bømlo's it
	 * writes the culture house's rooms by name. It writes them exactly as `stord-kulturhus` does,
	 * which is why every entry there needs its twin here: aliasing one of two calendars that agree
	 * turns their match into a mismatch (see the Bømlo block above).
	 *
	 * Evidence from `pnpm consolidate` on 2026-10-05, run over both sources before these entries
	 * existed: it refused "Ulven (og geitekillingane)" ×4 across Stord VGS konsertsal, "Språkkafé" ×4
	 * across Biblioteket and "Husflidslagdagen" across Vestibylen — the same names, at the same
	 * minute, split only because one side resolved and the other did not.
	 */
	{
		source: 'stord-aktivitetforalle',
		name: 'Storsalen',
		place: 'Stord kulturhus',
		evidence:
			'The same room name stord-kulturhus writes; "Songlaget Stordabuen: LET\'S GET LOUD" is listed by both at the same minutes.'
	},
	{
		source: 'stord-aktivitetforalle',
		name: 'Småsalen',
		place: 'Stord kulturhus',
		evidence: 'The small hall, written as stord-kulturhus writes it.'
	},
	{
		source: 'stord-aktivitetforalle',
		name: 'Vestibylen',
		place: 'Stord kulturhus',
		evidence: '"Husflidslagdagen" is in Vestibylen in both calendars at the same minute.'
	},
	{
		source: 'stord-aktivitetforalle',
		name: 'Stord VGS konsertsal',
		place: 'Stord vidaregåande skule',
		evidence:
			'"Ulven (og geitekillingane)" ×4 is at Stord VGS konsertsal in both calendars at the same minutes.'
	},
	/*
	 * Bømlo's library is in Bømlo kulturhus, and both of the house's calendars write it as
	 * "Biblioteket" — the word Stord's calendars use for Stord bibliotek. Listed for both sources
	 * at once, for the asymmetry reason in the Bømlo block above.
	 */
	{
		source: 'bomlo-aktivitetforalle',
		name: 'Biblioteket',
		place: 'Bømlo folkebibliotek',
		evidence:
			'"Oddgeir Bruaset - Vegen som vart min" 29 Oct 19:00 at Biblioteket is the author visit bomlobibliotek lists at "Bømlo folkebibliotek" at the same minute.'
	},
	{
		source: 'bomlo-kulturhus',
		name: 'Biblioteket',
		place: 'Bømlo folkebibliotek',
		evidence: 'The same "Oddgeir Bruaset" row as bomlo-aktivitetforalle, in the same room.'
	},
	{
		source: 'stord-aktivitetforalle',
		name: 'Biblioteket',
		place: 'Stord bibliotek',
		evidence:
			'"Språkkafé" ×4 is at Biblioteket in both calendars at the same minutes, and stord-kulturhus already resolves Biblioteket to Stord bibliotek.'
	},

	/*
	 * Stord kino: the cinema programme on the same site as `stord-kulturhus`, screening in the
	 * same two halls under the same names. Its twin entries, for the reason the Bømlo block gives.
	 */
	{
		source: 'stord-kino',
		name: 'Storsalen',
		place: 'Stord kulturhus',
		evidence:
			'The cinema page of stord.kulturhus.no, naming the house hall as the house programme does.'
	},
	{
		source: 'stord-kino',
		name: 'Småsalen',
		place: 'Stord kulturhus',
		evidence:
			'The cinema page of stord.kulturhus.no, naming the small hall as the house programme does.'
	}
];

/**
 * `source normalised name` → the place. Built once; the list is small and never changes at
 * runtime, and `comparePair` asks this question for every candidate pair in a time window.
 */
const bySourceAndName = new Map<string, string>(
	VENUE_ALIASES.map((alias) => [key(alias.source, alias.name), alias.place])
);

function key(source: string, name: string): string {
	return `${source.toLowerCase()} ${normaliseTitle(name)}`;
}

/**
 * What this source means by this venue name.
 *
 * Returns the name unchanged when nothing is listed — including when the source is unknown, which
 * is the case for a human submission. A person typing "Storsalen" into the form has not told us
 * which town's Storsalen they mean, and guessing on their behalf is exactly the merge that would
 * hide someone's event.
 */
export function resolveVenueName(sourceSlug: string | null, venueName: string): string {
	if (!sourceSlug) return venueName;
	return bySourceAndName.get(key(sourceSlug, venueName)) ?? venueName;
}

/**
 * Room names this list resolves to more than one building — `Storsalen`, `Biblioteket`.
 *
 * Derived, not maintained: the moment an entry sends a name to a second place, that name is shared.
 */
const SHARED_ROOM_NAMES: ReadonlySet<string> = (() => {
	const places = new Map<string, Set<string>>();
	for (const alias of VENUE_ALIASES) {
		const name = normaliseTitle(alias.name);
		places.set(name, (places.get(name) ?? new Set()).add(normaliseTitle(alias.place)));
	}
	return new Set([...places].filter(([, seen]) => seen.size > 1).map(([name]) => name));
})();

/**
 * The `venues.slug` this source's venue name is stored under.
 *
 * `slugifyVenue(name)`, except for a room name shared between buildings. `venues.slug` is unique
 * across every source, so "Storsalen" used to be ONE row holding Stord kulturhus' main hall and
 * Bømlo kulturhus' — and anything said about that row (its municipality, its address) was wrong for
 * half its events. A shared name is keyed with the building this source means instead:
 * `storsalen-stord-kulturhus`, `storsalen-boemlo-kulturhus`. The name shown stays "Storsalen".
 *
 * A source with no entry for a shared name — a submission, a calendar nobody has listed — keeps the
 * plain slug, because which building it means is exactly what we do not know.
 *
 * Every other name keys exactly as before, so no unshared venue is re-keyed by this.
 */
export function venueSlugFor(sourceSlug: string | null, venueName: string): string {
	if (!sourceSlug || !SHARED_ROOM_NAMES.has(normaliseTitle(venueName))) {
		return slugifyVenue(venueName);
	}
	const place = bySourceAndName.get(key(sourceSlug, venueName));
	return place ? slugifyVenue(`${venueName} ${place}`) : slugifyVenue(venueName);
}

/**
 * Room names: what a house's own calendar writes instead of the building — `Storsalen`,
 * `Litlesalen`, `Kulturhuskafeen`. Lowercased, distinct, and only those that do not already name
 * their town (`Stord VGS konsertsal` says where it is; `Storsalen` does not).
 *
 * The site shows these with the municipality beside them, "Storsalen – Bømlo", because both
 * culture houses run a cinema and a listing of films reads as one programme otherwise. Derived
 * from the aliases above, so a room written down there is labelled without a second list.
 */
export const ROOM_NAMES: readonly string[] = [
	...new Set(VENUE_ALIASES.map((alias) => alias.name.trim().toLowerCase()))
].filter((name) => !/\b(stord|bømlo|bomlo|fitjar)\b/.test(name));

/** The name to show for a venue: the room with its municipality, or the name as written. */
export function venueLabel(name: string, municipality: string | null): string {
	if (!municipality || !ROOM_NAMES.includes(name.trim().toLowerCase())) return name;
	return `${name} – ${municipality}`;
}

// Only verified buildings, never a municipality centroid. Resolve ambiguous room names
// against the reporting calendar before looking up the building.
export function venuePoint(
	source: string | null,
	name: string | null,
	municipality: string | null
) {
	if (!name || !municipality) return null;
	const place = resolveVenueName(source, name).trim().toLowerCase();
	switch (municipality + ':' + place) {
		// Kartverket, Kulturhusvegen 20, Bremnes, address 399514161
		case 'Bømlo:bømlo kulturhus':
			return { lat: 59.79473964, lon: 5.17202336 };
		// Kartverket SSR, place IDs 632131, 732384, 990957 respectively
		case 'Bømlo:bremnes kyrkje':
			return { lat: 59.79536, lon: 5.17431 };
		case 'Stord:stord kyrkje':
			return { lat: 59.78718, lon: 5.51046 };
		case 'Fitjar:fitjar kyrkje':
			return { lat: 59.9171, lon: 5.31921 };
		default:
			return null;
	}
}
