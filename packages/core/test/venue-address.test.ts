import { expect, it } from 'vitest';
import { addressPoint, addressQuery } from '../src/venue-address.ts';
const place = {
	address: 'Kulturhusvegen 20, 5430 Bremnes',
	municipality: 'Bømlo',
	postalCode: '5430'
};
const coords = { lat: 59.79474, lon: 5.17202 };
const match = {
	adressetekst: 'Kulturhusvegen 20',
	kommunenummer: '4613',
	postnummer: '5430',
	stedfestingverifisert: true,
	representasjonspunkt: coords
};
const data = { metadata: { totaltAntallTreff: 1 }, adresser: [match] };
it('restricts an address to its municipality and skips vague locations', () => {
	expect(addressQuery(place)).toContain('kommunenummer=4613');
	expect(addressQuery({ ...place, address: 'Storsalen' })).toBeNull();
	expect(addressQuery({ ...place, municipality: null })).toBeNull();
	expect(addressPoint(place, data)).toEqual(coords);
});
it('rejects nearby, unverified or ambiguous places', () => {
	for (const change of [
		{ postnummer: '5411' },
		{ kommunenummer: '4614' },
		{ adressetekst: 'Kulturhusvegen 20B' },
		{ stedfestingverifisert: false }
	]) {
		expect(addressPoint(place, { ...data, adresser: [{ ...match, ...change }] })).toBeNull();
	}
	expect(addressPoint(place, { ...data, metadata: { totaltAntallTreff: 2 } })).toBeNull();
});
