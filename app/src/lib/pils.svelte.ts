import { readStorage, writeStorage } from './client-id.ts';

const key = 'hendingar:pils';
let on = $state(false);

export function loadPils() {
	on = readStorage(key) === 'på';
}

export function pilsOn() {
	return on;
}

export function setPils(value: boolean) {
	on = value;
	writeStorage(key, value ? 'på' : 'av');
}
