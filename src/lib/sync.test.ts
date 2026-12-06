import { describe, expect, it } from 'vitest';
import { currentEntries, ENTRY_GROUPS, newEntry } from './budget';
import { householdSettings, me, members } from './household';
import { joining, receive, startSync } from './replica';
import { changes, emptyReplica, live, merge, record } from './sync';

const GROUPS = { purpose: 'what', amount: 'money', date: 'schedule' };
const rent = { id: 'rent', purpose: 'Rent', amount: -1000, date: '2026-01-01' };

/** Device `a` adds the rent at t=1 and device `b` receives it, so both start from the same entry. */
function twoDevices() {
	const a = record(emptyReplica('a'), [rent], GROUPS, 1);
	const b = merge(emptyReplica('b'), changes(a));
	return { a, b };
}

describe('sync engine', () => {
	// Proves: two devices that edit while apart end up with the same budget whichever way the changes
	// travel, and delivering a change again changes nothing.
	it.each([
		{
			why: 'same group: the later edit wins',
			editA: { at: 10, entry: { ...rent, amount: -1100 } },
			editB: { at: 20, entry: { ...rent, amount: -1200 } },
			result: [{ ...rent, amount: -1200 }]
		},
		{
			why: 'same group in the same millisecond: the device id decides, the same on both',
			editA: { at: 10, entry: { ...rent, amount: -1100 } },
			editB: { at: 10, entry: { ...rent, amount: -1200 } },
			result: [{ ...rent, amount: -1200 }]
		},
		{
			why: 'different groups: both edits stay',
			editA: { at: 10, entry: { ...rent, purpose: 'Huur' } },
			editB: { at: 20, entry: { ...rent, amount: -1200 } },
			result: [{ ...rent, purpose: 'Huur', amount: -1200 }]
		},
		{
			why: 'a field cleared on one device and changed in another group on the other',
			editA: { at: 10, entry: { id: 'rent', amount: -1000, date: '2026-01-01' } },
			editB: { at: 20, entry: { ...rent, date: '2026-02-01' } },
			result: [{ id: 'rent', amount: -1000, date: '2026-02-01' }]
		},
		{
			why: 'a deletion after an edit removes the entry',
			editA: { at: 10, entry: { ...rent, amount: -1100 } },
			editB: { at: 20, entry: undefined },
			result: []
		}
	])('$why', ({ editA, editB, result }) => {
		const { a, b } = twoDevices();
		const editedA = record(a, editA.entry ? [editA.entry] : [], GROUPS, editA.at);
		const editedB = record(b, editB.entry ? [editB.entry] : [], GROUPS, editB.at);

		const onA = merge(editedA, changes(editedB));
		const onB = merge(editedB, changes(editedA));

		expect(live(onA)).toEqual(result);
		expect(live(onB)).toEqual(result);
		expect(merge(onA, changes(editedB))).toBe(onA);
	});

	// Proves: a device that receives another's edits late, out of order and twice still ends up with its latest state.
	it('lands the same state from duplicate and out-of-order delivery', () => {
		const { a, b } = twoDevices();
		const first = record(a, [{ ...rent, amount: -1100 }], GROUPS, 10);
		const second = record(first, [{ ...rent, amount: -1100, purpose: 'Huur' }], GROUPS, 20);
		const third = record(second, [{ ...rent, amount: -1300, purpose: 'Huur' }], GROUPS, 30);
		const deltas = [changes(third, second.clock), changes(first, a.clock), changes(second, first.clock), changes(first, a.clock)];

		const received = deltas.reduce(merge, b);

		expect(live(received)).toEqual(live(third));
	});

	// Proves: a device that edits after receiving a change from a device whose clock runs ahead still
	// wins with its newer edit, instead of losing to the other device's future timestamp.
	it('stamps an edit after everything it has seen', () => {
		const { a, b } = twoDevices();
		const ahead = record(a, [{ ...rent, amount: -1100 }], GROUPS, 5_000);
		const caughtUp = merge(b, changes(ahead));
		const edited = record(caughtUp, [{ ...rent, amount: -1200 }], GROUPS, 100);

		expect(live(merge(ahead, changes(edited)))).toEqual([{ ...rent, amount: -1200 }]);
	});
});

describe('sync on this device', () => {
	// Proves: entries saved before sync existed come through untouched, edits from another device
	// show up in the budget, and a later edit here wins over them.
	it('keeps existing entries and shows merged edits', () => {
		const phone = newEntry({ owner: 'mia', purpose: 'Phone', amount: -30 });
		const gym = newEntry({ owner: 'mia', purpose: 'Gym', amount: -40, estimate: true });
		joining.set(false);
		currentEntries.set([phone, gym]);
		const stop = startSync();
		expect(currentEntries.get()).toEqual([phone, gym]);

		const other = record(emptyReplica('phone'), [{ ...phone, amount: -35 }, gym], ENTRY_GROUPS);
		receive('entries', changes(other));
		expect(currentEntries.get()).toEqual([{ ...phone, amount: -35 }, gym]);

		currentEntries.set([{ ...phone, amount: -35 }]);
		receive('entries', changes(other));
		expect(currentEntries.get()).toEqual([{ ...phone, amount: -35 }]);
		stop();
	});

	// Proves: a device that just paired takes the household's members and settings, even ones never
	// edited since sync began, instead of overwriting them with its own defaults.
	it('lets a newly paired device take the household as it is', () => {
		joining.set(true);
		members.set([{ id: 'placeholder', name: 'Me' }]);
		me.set('placeholder');
		householdSettings.set({ benefits: false });
		const stop = startSync();

		receive('household', changes(record(emptyReplica('host'), [{ id: 'household', benefits: true, currency: 'EUR' }], {}, 0)));
		receive('members', changes(record(emptyReplica('host'), [{ id: 'mia', name: 'Mia' }], {}, 0)));

		expect(householdSettings.get()).toEqual({ benefits: true, currency: 'EUR' });
		expect(members.get()).toEqual([{ id: 'mia', name: 'Mia' }]);
		expect(me.get()).toBe('mia');
		expect(joining.get()).toBe(false);
		stop();
	});
});
