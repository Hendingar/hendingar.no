import { z } from 'zod';

type Place = { address: string | null; municipality: string | null; postalCode: string | null };
const numbers: Record<string, string> = { Stord: '4614', Bømlo: '4613', Fitjar: '4615' };

// Send only an imported street and number within our coverage area. Never query by
// event title or venue name. Some sources append a comma and postal town.
export function addressQuery(place: Place) {
	const street = place.address?.split(',')[0]?.trim();
	const code = numbers[place.municipality ?? ''];
	if (!street || !/^\d{4}$/.test(code ?? '') || !/^([\p{L} .'-]+) \d{1,4}[a-z]?$/iu.test(street))
		return null;
	const params = new URLSearchParams({ sok: street, kommunenummer: code!, treffPerSide: '2' });
	return 'https://ws.geonorge.no/adresser/v1/sok?' + params;
}

const response = z.object({
	metadata: z.object({ totaltAntallTreff: z.number() }),
	adresser: z.array(
		z.object({
			adressetekst: z.string(),
			kommunenummer: z.string(),
			postnummer: z.string(),
			stedfestingverifisert: z.boolean(),
			representasjonspunkt: z.object({
				lat: z.number().min(59).max(61),
				lon: z.number().min(4).max(7)
			})
		})
	)
});
export function addressPoint(place: Place, data: unknown) {
	const result = response.parse(data);
	const match = result.adresser[0];
	if (
		result.metadata.totaltAntallTreff !== 1 ||
		result.adresser.length !== 1 ||
		!match?.stedfestingverifisert ||
		match.kommunenummer !== numbers[place.municipality ?? ''] ||
		(place.postalCode && match.postnummer !== place.postalCode) ||
		match.adressetekst.toLowerCase() !== place.address?.split(',')[0]?.trim().toLowerCase()
	)
		return null;
	return match.representasjonspunkt;
}
