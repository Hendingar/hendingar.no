// Use the common subset of PostgreSQL ARE and JS regular expressions on lower-case text.
const drink = '(øl|vin|pils|alkohol(haldig|holdig)?( drikke)?)';
const sale = '(sal|salg|servering|skjenking|skjenkjing)';
const boundary = '[^a-zæøå0-9]';

function phrases(parts: string[]) {
	return `(^|${boundary})(${parts.join('|')})($|${boundary})`;
}

export const service = phrases([
	`${sale} +av +${drink}`,
	`(sel|selger|selg|serverer|skjenker|skjenkjer|kjøpe|kjøpa) +${drink}`,
	`${drink} +(vert |blir )?(selt|solgt|selges|servert|serveres|til salgs?|til sals)`,
	`${drink}[- ]?${sale}`,
	`bar +med +${drink}`
]);

// Do not mistake a clock time, a price or an 18th anniversary for an age limit.
export const adult = phrases([
	'18[ –-]*års?[ –-]*grense',
	'(aldersgrense|aldersgrensa|id)[ :–-]*(er |på )?18( *år)?(?![.:][0-9])',
	'(frå|fra|minst|fylt|over) +18 +år',
	// "Bård Tufte Johansen — Prøver å være positiv (18 år)": a bracketed age in a title is a limit.
	'[(]18 *år[)]',
	'18[ ]*[+]'
]);

// An explicit exclusion overrides both an age limit and a venue permit.
export const noService = phrases([
	'(alkohol|rus)[ -]?fri(tt|e)?( +(arrangement|konsert|festival|kveld|tilstelling|område)|[.!]|$)',
	'(arrangementet|konserten|festivalen|kvelden) (er |vert |blir )?(alkohol|rus)fri(tt)?',
	`(ikkje|ikke|utan|uten|ingen|inga|intet) +(lov med |noko |noe )?(${sale} +av +)?${drink}([- ]?${sale})?`,
	`${drink} +(vert |blir |er )?(ikkje|ikke) +(selt|solgt|servert|tillate|tillatt)`,
	`${drink} +(selges|serveres) +(ikkje|ikke)`,
	`(ikkje|ikke) +(selge|selje|servere|skjenke) +${drink}`
]);
