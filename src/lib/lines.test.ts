import { describe, expect, it } from 'vitest';
import { addLine, currentEntries, entries, environment, lineTotal, newEntry, removeLine, updateLine } from './budget';

describe('expense parts', () => {
	// Proves: a part that grows comes out of the rest and raises the total only once the rest is
	// used up; a part that shrinks or goes lowers the total and leaves the rest alone.
	it('take from the rest first, and give back to the total', () => {
		const rent = newEntry({ owner: 'mia', purpose: 'Rent', amount: -1073.76 });
		environment.set('current');
		currentEntries.set([rent]);
		const total = () => entries.get()[0].amount;
		const rest = () => -total() - lineTotal(entries.get()[0].parts);

		const service = addLine(rent.id, 'parts');
		updateLine(rent.id, 'parts', service, { label: 'Service costs', amount: 150 });
		expect([total(), rest()]).toEqual([-1073.76, 923.76]);

		updateLine(rent.id, 'parts', service, { amount: 120 });
		expect([total(), rest()]).toEqual([-1043.76, 923.76]);

		removeLine(rent.id, 'parts', service);
		expect([total(), rest()]).toEqual([-923.76, 923.76]);

		const parking = addLine(rent.id, 'parts');
		updateLine(rent.id, 'parts', parking, { label: 'Parking', amount: 1000 });
		expect([total(), rest()]).toEqual([-1000, 0]);
	});
});
