import { describe, expect, it } from 'vitest';
import { newEntry } from './budget';
import { type Arrangement, arrangeEntries, hold } from './grouping';

const entry = (purpose: string, amount: number, category: string) => newEntry({ owner: 'mia', purpose, amount, category });
const perMonth = (e: { amount: number }) => e.amount;
const view = (fields: Partial<Arrangement>): Arrangement => ({
	group: 'none',
	sort: 'none',
	descending: false,
	groupOrder: 'ascending',
	customGroups: {},
	...fields
});
const names = (groups: { label: string; entries: { purpose: string }[] }[]) =>
	groups.map((group) => [group.label, group.entries.map((e) => e.purpose)]);

describe('arrangeEntries', () => {
	it('groups by category, uncategorised last, and sorts by amount within each group', () => {
		const list = [entry('Snacks', -20, 'Food'), entry('Stray', -5, ''), entry('Rent', -1000, 'Housing'), entry('Groceries', -200, 'food')];
		const groups = arrangeEntries(list, view({ group: 'category', sort: 'amount' }), perMonth);
		expect(names(groups)).toEqual([
			['Food', ['Groceries', 'Snacks']],
			['Housing', ['Rent']],
			['Uncategorised', ['Stray']]
		]);
		expect(groups[1].fields).toEqual({ category: 'Housing' });
	});

	it('orders groups descending or by hand, with groups not yet placed after the placed ones', () => {
		const list = [entry('Rent', -1000, 'Housing'), entry('Stray', -5, ''), entry('Bread', -3, 'Food'), entry('Vet', -50, 'Pets')];
		const labels = (fields: Partial<Arrangement>) => arrangeEntries(list, view({ group: 'category', ...fields }), perMonth).map((g) => g.label);
		expect(labels({ groupOrder: 'descending' })).toEqual(['Pets', 'Housing', 'Food', 'Uncategorised']);
		expect(labels({ groupOrder: 'custom', customGroups: { category: ['pets', ''] } })).toEqual(['Pets', 'Uncategorised', 'Food', 'Housing']);
	});

	it('keeps entries without the sorted value last in either direction', () => {
		const list = [newEntry({ owner: 'mia', purpose: 'B', party: '' }), newEntry({ owner: 'mia', purpose: 'A', party: 'Odido' }), newEntry({ owner: 'mia', purpose: 'C', party: 'Albert Heijn' })];
		const order = (descending: boolean) => arrangeEntries(list, view({ sort: 'party', descending }), perMonth)[0].entries.map((e) => e.purpose);
		expect(order(false)).toEqual(['C', 'A', 'B']);
		expect(order(true)).toEqual(['A', 'C', 'B']);
	});
});

describe('hold', () => {
	it('keeps an edited entry in its group until released, and puts new entries where they belong', () => {
		const rent = entry('Rent', -1000, 'Housing');
		const food = entry('Groceries', -200, 'Food');
		const arrangement = view({ group: 'category' });
		const before = arrangeEntries([rent, food], arrangement, perMonth);

		const edited = { ...rent, category: 'Food' };
		const snack = entry('Snacks', -20, 'Food');
		const after = hold(arrangeEntries([edited, food, snack], arrangement, perMonth), before);

		expect(names(after)).toEqual([
			['Food', ['Groceries', 'Snacks']],
			['Housing', ['Rent']]
		]);
		expect(after[1].entries[0].category).toBe('Food');
	});

	it('moves groups when their order changes while rows are held', () => {
		const list = [entry('Rent', -1000, 'Housing'), entry('Bread', -3, 'Food')];
		const before = arrangeEntries(list, view({ group: 'category' }), perMonth);
		const after = hold(arrangeEntries(list, view({ group: 'category', groupOrder: 'descending' }), perMonth), before);
		expect(after.map((group) => group.label)).toEqual(['Housing', 'Food']);
	});
});
