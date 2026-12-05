import { describe, expect, it } from 'vitest';
import { type Backup, decrypt, encrypt, readBackup, restore } from './backup';
import { currentEntries, entries, newEntry } from './budget';

const backup = (owner: string, ids: string[]): Backup => ({
	format: 'household-budget-backup',
	version: 1,
	exportedAt: '2026-12-05T12:00:00Z',
	member: { name: 'Mia' },
	currency: 'EUR',
	entries: ids.map((id) => ({ ...newEntry({ owner, purpose: id, amount: -10 }), id }))
});

describe('backups', () => {
	// Proves: an encrypted export opens with the PIN it was made with, and with no other PIN.
	it('round-trips through PIN encryption', async () => {
		const original = backup('mia', ['rent']);
		const file = await encrypt(original, '482913');
		expect(JSON.stringify(file)).not.toContain('rent');
		expect(await decrypt(file, '482913')).toEqual(original);
		expect(await decrypt(file, '482914')).toBeUndefined();
	}, 20_000);

	// Proves: files that aren't exports, or come from a newer app, are refused with a reason.
	it.each([
		{ text: 'not json', why: 'not JSON' },
		{ text: '{"format":"something-else"}', why: 'another format' },
		{ text: '{"format":"household-budget-backup","version":99}', why: 'a newer version' }
	])('refuses $why', ({ text }) => {
		expect(typeof readBackup(text)).toBe('string');
	});

	// Proves: importing replaces your own copies, and never overwrites another member's entry with the same id.
	it('restores into the current member without touching others', () => {
		currentEntries.set([
			{ ...newEntry({ owner: 'mia', purpose: 'old rent', amount: -900 }), id: 'rent' },
			{ ...newEntry({ owner: 'sam', purpose: 'sam gym', amount: -30 }), id: 'gym' }
		]);
		expect(restore(backup('someone', ['rent', 'gym']), 'mia')).toBe(2);
		const after = entries.get();
		expect(after.find((entry) => entry.id === 'rent')).toMatchObject({ owner: 'mia', purpose: 'rent' });
		expect(after.find((entry) => entry.id === 'gym')).toMatchObject({ owner: 'sam', purpose: 'sam gym' });
		expect(after.filter((entry) => entry.owner === 'mia').map((entry) => entry.purpose).sort()).toEqual(['gym', 'rent']);
	});
});
