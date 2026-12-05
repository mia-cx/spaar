import { describe, expect, it } from 'vitest';
import { isRent, newEntry, spread } from './budget';
import { shareEntries } from './household';

describe('shared expenses', () => {
	// Proves: the person charged keeps the whole bill, each sharer pays them back a percentage or a
	// fixed amount, the owner receives exactly that as income, and only the owner's rent is rent.
	it('move each share from the sharer to the owner', () => {
		const names = new Map([
			['sam', 'Sam'],
			['mia', 'Mia'],
			['kim', 'Kim']
		]);
		const rent = newEntry({
			owner: 'sam',
			purpose: 'Rent',
			amount: -1000,
			category: 'Housing',
			shares: { mia: { value: 37.5, unit: 'percent' }, kim: { value: 250, unit: 'amount' }, gone: { value: 10, unit: 'percent' } }
		});

		const moved = shareEntries(rent, names);
		const perMember = (owner: string) => moved.filter((entry) => entry.owner === owner).reduce((sum, entry) => sum + spread(entry), 0);

		expect(perMember('mia')).toBe(-375);
		expect(perMember('kim')).toBe(-250);
		expect(perMember('sam')).toBe(625);
		expect(moved.filter((entry) => entry.owner === 'sam').every((entry) => entry.tax === 'untaxed')).toBe(true);
		expect([rent, ...moved].filter(isRent)).toEqual([rent]);
	});
});
