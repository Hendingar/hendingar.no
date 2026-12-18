import { expect, test } from 'vitest';
import { adult, noService, service } from './pils-signals.ts';
import { permits } from './beer-permits.ts';

test('culture houses need an event signal, including when only the room is named', () => {
	const names = permits.flatMap((p) => p.names);
	for (const place of [
		'bømlo kulturhus',
		'stord kulturhus',
		'fitjar kulturhus',
		'storsalen',
		'litlesalen',
		'småsalen'
	]) {
		expect(names).not.toContain(place);
	}
});

test('either an age limit or alcohol service is enough', () => {
	for (const text of [
		'18-årsgrense',
		'aldersgrense: 18 år',
		'id 18',
		'18+',
		'frå 18 år',
		'show (18 år)'
	]) {
		expect(text).toMatch(new RegExp(adult));
	}
	for (const text of [
		'sal av øl og vin',
		'salg av alkohol',
		'vinservering',
		'vi serverer øl',
		'øl til sals'
	]) {
		expect(text).toMatch(new RegExp(service));
	}
});

test('negative statements and unrelated numbers', () => {
	for (const text of [
		'ikkje sal av øl',
		'ingen alkoholservering',
		'18+ alkoholfri konsert',
		'rusfritt arrangement'
	]) {
		expect(text).toMatch(new RegExp(noService));
	}
	for (const text of ['kl. 18:00', '18 år på scena', '18. desember', 'konsert', 'sal av vimplar']) {
		expect(text).not.toMatch(new RegExp(adult));
		expect(text).not.toMatch(new RegExp(service));
	}
	expect('sal av øl og alkoholfri drikke').not.toMatch(new RegExp(noService));
});
