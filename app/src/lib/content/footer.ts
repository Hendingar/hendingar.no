/**
 * The footer's links, as data. Grouped by what the reader came for rather than listed in one
 * wrapped line of dots, where /statistikk and /ki — the two pages nobody finds by browsing — sat
 * fifth and sixth in a row of eight with nothing to say why they were worth a click.
 */

export interface FooterLink {
	readonly href: string;
	readonly label: string;
	/** One line on why to click. Only the extras carry one: the rest name themselves. */
	readonly note?: string;
}

export interface FooterGroup {
	readonly heading: string;
	readonly links: readonly FooterLink[];
}

/** The extras: worth finding, and invisible from the listing. Drawn first and larger. */
export const FOOTER_EXTRAS: FooterGroup = {
	heading: 'Knask',
	links: [
		{
			href: '/ki',
			label: 'Bruk med KI',
			note: 'Kopla Claude eller ChatGPT til hendingar.no/mcp og spør kva som skjer.'
		},
		{
			href: '/statistikk',
			label: 'Statistikk',
			note: 'Kor mange som brukar sida, kva dei ser på og når. Anonymt og ope.'
		},
		{
			href: '/haugen',
			label: 'Høyr med haugen',
			note: 'Alle hendingane i ein haug. Sei kva du har lyst til, så finn haugen det.'
		},
		{
			href: '/datasamling',
			label: 'Kjelder',
			note: 'Kvar kvar einaste hending kjem frå, og når vi sist henta.'
		}
	]
};

export const FOOTER_GROUPS: readonly FooterGroup[] = [
	{
		heading: 'Finn fram',
		links: [
			{ href: '/hendingar', label: 'Alle hendingar' },
			{ href: '/kalender', label: 'Kalender' },
			{ href: '/denne-helga', label: 'Denne helga' },
			{ href: '/alltid-ope', label: 'Alltid ope' },
			{ href: '/send-inn', label: 'Send inn' }
		]
	},
	{
		heading: 'Bidra',
		links: [
			{
				href: 'https://github.com/Hendingar/hendingar.no/blob/main/CONTRIBUTING.md',
				label: 'Slik bidreg du'
			},
			{ href: 'https://github.com/Hendingar/hendingar.no', label: 'Kjeldekode på GitHub' },
			{
				href: 'https://github.com/Hendingar/hendingar.no/issues/new?template=event-source.yml',
				label: 'Tips om ei kjelde'
			},
			{ href: '/innsendingar', label: 'Innsendingar' }
		]
	}
];
