import { describe, expect, it } from 'vitest';
import { ROOM_NAMES, venueLabel } from '../src/venue-aliases.ts';

describe('venueLabel', () => {
	it('names the town beside a room both culture houses could mean', () => {
		expect(venueLabel('Storsalen', 'Bømlo')).toBe('Storsalen – Bømlo');
		expect(venueLabel('Storsalen', 'Stord')).toBe('Storsalen – Stord');
		expect(venueLabel('Litlesalen', 'Bømlo')).toBe('Litlesalen – Bømlo');
		expect(venueLabel('Småsalen', 'Stord')).toBe('Småsalen – Stord');
	});

	it('leaves a building, an unplaced room and a self-placing name alone', () => {
		expect(venueLabel('Stord kulturhus', 'Stord')).toBe('Stord kulturhus');
		expect(venueLabel('Storsalen', null)).toBe('Storsalen');
		expect(venueLabel('Stord VGS konsertsal', 'Stord')).toBe('Stord VGS konsertsal');
		expect(venueLabel('Biblioteket Stord Kulturhus', 'Stord')).toBe('Biblioteket Stord Kulturhus');
	});

	it('lists every cinema hall', () => {
		expect(ROOM_NAMES).toEqual(expect.arrayContaining(['storsalen', 'litlesalen', 'småsalen']));
	});
});
