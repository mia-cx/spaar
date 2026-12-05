import { describe, expect, it } from 'vitest';
import {
	addEntries,
	adoptProjection,
	currentEntries,
	discardProjection,
	entries,
	environment,
	newEntry,
	projection,
	removeEntries,
	updateEntry
} from './budget';

const amounts = () => Object.fromEntries(entries.get().map((entry) => [entry.purpose, entry.amount]));

describe('projected budget', () => {
	// Proves: the projection is a what-if on top of today. Its edits never touch today's budget,
	// today's edits still reach entries it leaves alone, and making one person's projection current
	// carries over their changes only; discarding drops only theirs too.
	it('changes only the projection, follows today elsewhere, and moves over per person', () => {
		const rent = newEntry({ owner: 'mia', purpose: 'Rent', amount: -1000 });
		const phone = newEntry({ owner: 'mia', purpose: 'Phone', amount: -30 });
		const gym = newEntry({ owner: 'mia', purpose: 'Gym', amount: -40 });
		const fuel = newEntry({ owner: 'sam', purpose: 'Fuel', amount: -175 });
		environment.set('current');
		currentEntries.set([rent, phone, gym, fuel]);
		projection.set({ changed: {}, removed: [] });

		environment.set('projected');
		updateEntry(rent.id, { amount: -1100 });
		removeEntries(new Set([gym.id]));
		addEntries([newEntry({ owner: 'mia', purpose: 'Driving lessons', amount: -850 })]);
		updateEntry(fuel.id, { amount: -200 });

		environment.set('current');
		expect(amounts()).toEqual({ Rent: -1000, Phone: -30, Gym: -40, Fuel: -175 });
		updateEntry(phone.id, { amount: -35 });

		environment.set('projected');
		expect(amounts()).toEqual({ Rent: -1100, Phone: -35, Fuel: -200, 'Driving lessons': -850 });

		adoptProjection('mia');
		environment.set('current');
		expect(amounts()).toEqual({ Rent: -1100, Phone: -35, Fuel: -175, 'Driving lessons': -850 });

		environment.set('projected');
		expect(amounts()).toEqual({ Rent: -1100, Phone: -35, Fuel: -200, 'Driving lessons': -850 });
		discardProjection('sam');
		expect(amounts()).toEqual({ Rent: -1100, Phone: -35, Fuel: -175, 'Driving lessons': -850 });
	});
});
