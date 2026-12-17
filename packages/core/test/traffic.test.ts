import { describe, expect, it } from 'vitest';
import {
	classifyReferrer,
	deviceOf,
	referrerHost,
	regionOf,
	returnBucket
} from '../src/traffic.ts';

const OWN = 'hendingar.no';
const SOURCES = ['detskjer.sunnhordland.no', 'stord.kommune.no'];

describe('referrerHost', () => {
	it('keeps the host and drops everything that could identify a search or a person', () => {
		expect(referrerHost('https://www.google.no/search?q=konsert+stord')).toBe('google.no');
		expect(referrerHost('https://www.facebook.com/some.persons.profile')).toBe('facebook.com');
	});

	it('is null for no referrer and for nonsense', () => {
		expect(referrerHost('')).toBeNull();
		expect(referrerHost('not a url')).toBeNull();
	});
});

describe('classifyReferrer', () => {
	it.each([
		[null, 'direct'],
		['google.no', 'search'],
		['google.com', 'search'],
		['duckduckgo.com', 'search'],
		['l.facebook.com', 'social'],
		['m.facebook.com', 'social'],
		['instagram.com', 'social'],
		['t.co', 'social'],
		['chatgpt.com', 'assistant'],
		['claude.ai', 'assistant'],
		// Gemini is a Google host and must not be counted as search.
		['gemini.google.com', 'assistant'],
		['detskjer.sunnhordland.no', 'source'],
		['www.stord.kommune.no', 'source'],
		['someones-blog.example', 'other']
	] as const)('%s is %s', (host, kind) => {
		expect(classifyReferrer(host, OWN, SOURCES)).toBe(kind);
	});

	it('counts our own pages as direct, not as a referral', () => {
		expect(classifyReferrer('hendingar.no', OWN, SOURCES)).toBe('direct');
		expect(classifyReferrer('www.hendingar.no', OWN, SOURCES)).toBe('direct');
	});

	it('does not mistake a lookalike for a known host', () => {
		expect(classifyReferrer('notfacebook.com', OWN, SOURCES)).toBe('other');
		expect(classifyReferrer('evilstord.kommune.no.example', OWN, SOURCES)).toBe('other');
	});
});

describe('returnBucket', () => {
	const today = '2026-12-17';
	it.each([
		[null, 'first'],
		['garbage', 'first'],
		['2026-12-18', 'first'], // a date in the future is not evidence of anything
		['2026-12-17', 'day'],
		['2026-12-16', 'day'],
		['2026-12-12', 'week'],
		['2026-11-20', 'month'],
		['2026-01-01', 'older']
	] as const)('last visit %s is %s', (last, bucket) => {
		expect(returnBucket(last, today)).toBe(bucket);
	});
});

describe('regionOf', () => {
	it('reads only the time zone setting', () => {
		expect(regionOf('Europe/Oslo')).toBe('norway');
		expect(regionOf('Europe/Berlin')).toBe('europe');
		expect(regionOf('America/New_York')).toBe('elsewhere');
		expect(regionOf(undefined)).toBe('elsewhere');
	});
});

describe('deviceOf', () => {
	it('uses the layout’s own breakpoints', () => {
		expect(deviceOf(390)).toBe('phone');
		expect(deviceOf(768)).toBe('tablet');
		expect(deviceOf(1440)).toBe('desktop');
	});
});
