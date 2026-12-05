import { describe, expect, it } from 'vitest';
import { addLine, currentEntries, entries, environment, newEntry, removeLine, updateLine } from './budget';

describe('expense parts', () => {
	// Proves: an expense's total is its rest plus its parts. Adding, changing or removing a part moves
	// the total and keeps the rest (the bare rent), so removing service costs lowers the rent.
	it('keep the rest and move the total', () => {
		const rent = newEntry({ owner: 'mia', purpose: 'Rent', amount: -1073.76 });
		environment.set('current');
		currentEntries.set([rent]);
		const total = () => entries.get()[0].amount;

		const service = addLine(rent.id, 'parts');
		updateLine(rent.id, 'parts', service, { label: 'Service costs', amount: 150 });
		expect(total()).toBe(-1223.76);

		updateLine(rent.id, 'parts', service, { amount: 120 });
		expect(total()).toBe(-1193.76);

		removeLine(rent.id, 'parts', service);
		expect(total()).toBe(-1073.76);
	});
});
