import { getTestStorage, useTestStorageEngine } from '@nanostores/persistent';
import { atom } from 'nanostores';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { currentEntries, ENTRY_GROUPS, newEntry, spread } from './budget';
import { me, memberKeys, members, privateTotals, setPin, switchMember } from './household';
import { benefitEntries } from './nl/benefits';
import { withNet } from './nl/income';
import { newHouseholdKey, prove } from './pairing';
import type { Peer } from './peer';
import { createPinLock } from './pin';
import { joining, receive, startSync } from './replica';
import { changes, emptyReplica, record } from './sync';

// The network, as this device sees it: who is connected, what it sends, and a way to deliver messages.
const net = vi.hoisted(() => ({ sent: [] as { to: string; body: unknown }[], listeners: new Set<(from: string, body: unknown) => void>() }));
vi.mock('./peer', () => ({
	self: 'laptop',
	peers: atom<Peer[]>([]),
	send: (to: string, body: unknown) => net.sent.push({ to, body }),
	onMessage: (listener: (from: string, body: unknown) => void) => {
		net.listeners.add(listener);
		return () => net.listeners.delete(listener);
	}
}));
const { peers } = await import('./peer');
// What this device keeps, as it would land in localStorage.
useTestStorageEngine();

const deliver = (from: string, body: unknown) => net.listeners.forEach((listener) => listener(from, body));
const settle = () => new Promise((resolve) => setTimeout(resolve, 50));
const sentTo = (peer: string) => JSON.stringify(net.sent.filter(({ to }) => to === peer).map(({ body }) => body));
const connect = (...ids: string[]) => peers.set(ids.map((id) => ({ id, label: 'Phone', via: 'direct', emoji: [] })));

beforeEach(() => {
	net.sent.length = 0;
	joining.set(false);
	peers.set([]);
});

describe('private entries', () => {
	// Proves: a device that hasn't proved Mia's key gets none of her private entry's details, only a
	// total, while her shared entries and the private entries of a member without a PIN still arrive;
	// a device that proves her key gets the private entry in full.
	it('reach only devices that prove the owner’s key', async () => {
		const key = newHouseholdKey();
		members.set([
			{ id: 'mia', name: 'Mia', pin: await createPinLock('1234', key) },
			{ id: 'sam', name: 'Sam' }
		]);
		memberKeys.set({ mia: key });
		me.set('mia');
		currentEntries.set([
			newEntry({ owner: 'mia', visibility: 'personal', purpose: 'Therapy', amount: -80 }),
			newEntry({ owner: 'mia', purpose: 'Rent', amount: -1000 }),
			newEntry({ owner: 'sam', visibility: 'personal', purpose: 'Gym', amount: -30 })
		]);
		const stop = startSync();

		connect('sam-phone', 'mia-phone');
		await settle();
		deliver('sam-phone', { holds: {} });
		deliver('mia-phone', { holds: { mia: await prove(key, 'mia-phone>laptop', []) } });
		await settle();

		expect(sentTo('sam-phone')).not.toContain('Therapy');
		expect(sentTo('sam-phone')).toContain('Rent');
		expect(sentTo('sam-phone')).toContain('Gym');
		expect(sentTo('sam-phone')).toContain('derived:total:mia:Personal:out');
		expect(sentTo('mia-phone')).toContain('Therapy');
		stop();
	});

	// Proves: a device without the owner's key keeps no contents of an entry that turned private, shows
	// it nowhere, and doesn't mistake its absence for a deletion to pass on.
	it('lose their contents on devices without the key, without being deleted', async () => {
		members.set([{ id: 'mia', name: 'Mia', pin: await createPinLock('1234', newHouseholdKey()) }]);
		memberKeys.set({});
		currentEntries.set([]);
		const stop = startSync();
		connect('mia-phone');
		deliver('mia-phone', { holds: {} });
		await settle();

		const rent = newEntry({ owner: 'mia', purpose: 'Rent', amount: -1000 });
		const shared = record(emptyReplica('mia-phone'), [rent], ENTRY_GROUPS, 1);
		receive('entries', changes(shared));
		expect(currentEntries.get().map((entry) => entry.purpose)).toEqual(['Rent']);

		receive('entries', changes(record(shared, [{ ...rent, visibility: 'personal' }], ENTRY_GROUPS, 2)));
		await settle();

		expect(currentEntries.get()).toEqual([]);
		const kept = JSON.parse(getTestStorage()['budget:sync']!).records[rent.id];
		expect(Object.keys(kept)).toEqual(['sharing']);
		const sentAboutRent = net.sent.flatMap(({ body }) => (body as { records?: Record<string, unknown> }).records?.[rent.id] ?? []);
		expect(sentAboutRent).toEqual([]);
		stop();
	});

	// Proves: the device where a member sets their PIN keeps their private entries; it holds their key from that moment.
	it('stay on the device where their owner sets a PIN', async () => {
		members.set([{ id: 'mia', name: 'Mia' }]);
		memberKeys.set({});
		me.set('mia');
		currentEntries.set([newEntry({ owner: 'mia', visibility: 'personal', purpose: 'Therapy', amount: -80 })]);
		const stop = startSync();

		await setPin('1234');

		expect(currentEntries.get().map((entry) => entry.purpose)).toEqual(['Therapy']);
		stop();
	});

	// Proves: entering a member's PIN on a device gives it their key, so it can receive their private
	// entries; a wrong PIN gives nothing.
	it('open to a device once someone enters the owner’s PIN there', async () => {
		const key = newHouseholdKey();
		members.set([
			{ id: 'mia', name: 'Mia', pin: await createPinLock('1234', key) },
			{ id: 'sam', name: 'Sam' }
		]);
		memberKeys.set({});
		me.set('sam');

		expect(await switchMember('mia', '9999')).toBe(false);
		expect(memberKeys.get()).toEqual({});
		expect(await switchMember('mia', '1234')).toBe(true);
		expect(memberKeys.get()).toEqual({ mia: key });
	});

	// Proves: a device that has only a member's private totals works out the same tax, net pay and
	// toeslagen as a device with their private entries, within a euro a year.
	it('add up to the same budget as totals', () => {
		const people = [
			{ id: 'mia', name: 'Mia' },
			{ id: 'sam', name: 'Sam' }
		];
		const entries = [
			newEntry({ owner: 'mia', visibility: 'personal', tax: 'wage', amount: 2_400, deductions: [{ id: 'p', label: 'Pension', amount: 90 }], date: '2026-01-25' }),
			newEntry({ owner: 'mia', visibility: 'household', purpose: 'Rent', amount: -900, parts: [{ id: 's', label: 'Service', amount: 60 }], date: '2026-01-01' }),
			newEntry({ owner: 'mia', visibility: 'category', category: 'Food', amount: -250, date: '2026-01-03' }),
			newEntry({ owner: 'sam', tax: 'self', amount: 900, date: '2026-01-15' })
		];
		const totals = [...entries.filter((entry) => entry.owner !== 'mia'), ...privateTotals(entries, new Set(['mia']))];
		const yearly = (list: typeof entries) => {
			const netted = withNet(list, 2026).reduce((sum, entry) => sum + spread(entry, 'year'), 0);
			const benefits = benefitEntries(list, people, 2026).reduce((sum, entry) => sum + spread(entry, 'year'), 0);
			return { netted, benefits };
		};

		const full = yearly(entries);
		const folded = yearly(totals);

		expect(folded.benefits).toBeGreaterThan(0);
		expect(folded.netted).toBeCloseTo(full.netted, -0.3);
		expect(folded.benefits).toBeCloseTo(full.benefits, -0.3);
	});
});
