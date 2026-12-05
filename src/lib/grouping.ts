/**
 * Grouping and sorting for the entries table, like GitHub Projects: group by
 * a column (or by income and spending), sort rows within each group.
 */
import {
	categoryOf,
	describeFrequency,
	type Entry,
	type EntryFields,
	monthsBetween,
	TAX_KINDS,
	UNCATEGORISED,
	VISIBILITIES
} from './budget';

export interface EntryGroup {
	key: string;
	label: string;
	entries: Entry[];
	/** What a new entry added to this group starts with, so it lands in the group. */
	fields: EntryFields;
}

interface Grouping {
	key: (entry: Entry) => string;
	label: (entry: Entry) => string;
	/** Groups show in this order, whatever the sort direction. */
	rank: (entry: Entry) => string | number;
	fields: (entry: Entry) => EntryFields;
}

/** Sorts after every name, so empty values come last. */
const LAST = '￿';
const text = (value: string | undefined) => value?.trim() ?? '';
const index = (keys: object, key: string) => Object.keys(keys).indexOf(key);
const SPENDING = 'spending';
const taxKey = (entry: Entry) => (entry.amount < 0 ? SPENDING : (entry.tax ?? 'net'));

const byText = (field: 'party' | 'purpose' | 'account', empty: string): Grouping => ({
	key: (entry) => text(entry[field]).toLowerCase(),
	label: (entry) => text(entry[field]) || empty,
	rank: (entry) => text(entry[field]).toLowerCase() || LAST,
	fields: (entry) => ({ [field]: text(entry[field]) })
});

const GROUPINGS = {
	direction: {
		key: (entry) => (entry.amount > 0 ? 'in' : entry.amount < 0 ? 'out' : 'zero'),
		label: (entry) => (entry.amount > 0 ? 'Income' : entry.amount < 0 ? 'Spending' : 'No amount yet'),
		rank: (entry) => (entry.amount > 0 ? 0 : entry.amount < 0 ? 1 : 2),
		fields: () => ({})
	},
	party: byText('party', 'No name'),
	purpose: byText('purpose', 'No purpose'),
	category: {
		key: (entry) => text(entry.category).toLowerCase(),
		label: categoryOf,
		rank: (entry) => text(entry.category).toLowerCase() || LAST,
		fields: (entry) => ({ category: text(entry.category) })
	},
	account: byText('account', 'No account'),
	every: {
		key: (entry) => `${entry.every} ${entry.unit}`,
		label: (entry) => describeFrequency(entry).replace(/^e/, 'E'),
		rank: monthsBetween,
		fields: ({ every, unit }) => ({ every, unit })
	},
	tax: {
		key: taxKey,
		label: (entry) => (entry.amount < 0 ? 'Spending' : TAX_KINDS[entry.tax ?? 'net']),
		rank: (entry) => (entry.amount < 0 ? LAST : index(TAX_KINDS, taxKey(entry))),
		fields: (entry) => (entry.amount < 0 ? {} : { tax: entry.tax })
	},
	visibility: {
		key: (entry) => entry.visibility,
		label: (entry) => VISIBILITIES[entry.visibility],
		rank: (entry) => index(VISIBILITIES, entry.visibility),
		fields: ({ visibility }) => ({ visibility })
	},
	date: {
		key: (entry) => entry.date.slice(0, 7),
		label: (entry) => new Date(`${entry.date}T00:00:00`).toLocaleDateString('en-GB', { month: 'long', year: 'numeric' }),
		rank: (entry) => entry.date.slice(0, 7),
		fields: () => ({})
	}
} satisfies Record<string, Grouping>;

export type GroupBy = 'none' | keyof typeof GROUPINGS;
/** Columns the table can group by, besides income and spending. */
export const GROUPABLE: readonly string[] = Object.keys(GROUPINGS);

export type SortBy = 'none' | 'party' | 'purpose' | 'amount' | 'tax' | 'every' | 'date' | 'category' | 'account' | 'visibility' | 'perMonth';
export const SORTABLE: readonly SortBy[] = ['party', 'purpose', 'amount', 'tax', 'every', 'date', 'category', 'account', 'visibility', 'perMonth'];

/** Groups in their natural order (A to Z, shortest repeat first, ...), reversed, or as the person dragged them. */
export type GroupOrder = 'ascending' | 'descending' | 'custom';

export interface Arrangement {
	group: GroupBy;
	sort: SortBy;
	descending: boolean;
	groupOrder: GroupOrder;
	/** Group keys in the person's own order, per grouping; groups not listed follow in natural order. */
	customGroups: Partial<Record<GroupBy, string[]>>;
}

/** The value an entry sorts by; empty text always sorts last. */
function sortValue(entry: Entry, sort: SortBy, perMonth: (entry: Entry) => number): string | number {
	switch (sort) {
		case 'amount':
			return entry.amount;
		case 'perMonth':
			return perMonth(entry);
		case 'every':
			return monthsBetween(entry);
		case 'date':
			return entry.date;
		case 'tax':
			return entry.amount < 0 ? LAST : index(TAX_KINDS, taxKey(entry));
		case 'visibility':
			return index(VISIBILITIES, entry.visibility);
		case 'category':
			return categoryOf(entry) === UNCATEGORISED ? LAST : categoryOf(entry).toLowerCase();
		case 'party':
		case 'purpose':
		case 'account':
			return text(entry[sort]).toLowerCase() || LAST;
		default:
			return 0;
	}
}

const compare = (a: string | number, b: string | number) =>
	typeof a === 'number' && typeof b === 'number' ? a - b : String(a).localeCompare(String(b));

/**
 * `list` in groups, each sorted. Ties keep the order entries were added in.
 * `perMonth` gives an entry's amount per month as the table shows it.
 */
export function arrangeEntries(
	list: readonly Entry[],
	{ group, sort, descending, groupOrder, customGroups }: Arrangement,
	perMonth: (entry: Entry) => number
): EntryGroup[] {
	const added = new Map(list.map((entry, position) => [entry.id, position]));
	const values = new Map(list.map((entry) => [entry.id, sortValue(entry, sort, perMonth)]));
	const sorted = [...list].sort((a, b) => {
		const [x, y] = [values.get(a.id)!, values.get(b.id)!];
		const empty = Number(x === LAST) - Number(y === LAST);
		const order = empty || (descending ? compare(y, x) : compare(x, y));
		return order || added.get(a.id)! - added.get(b.id)!;
	});
	if (group === 'none') return [{ key: '', label: '', entries: sorted, fields: {} }];

	const grouping: Grouping = GROUPINGS[group];
	// The first entry added names its group, so "food" typed later doesn't rename "Food".
	const groups = new Map<string, EntryGroup & { rank: string | number }>();
	for (const entry of list) {
		const key = grouping.key(entry);
		if (!groups.has(key)) groups.set(key, { key, label: grouping.label(entry), entries: [], fields: grouping.fields(entry), rank: grouping.rank(entry) });
	}
	for (const entry of sorted) groups.get(grouping.key(entry))!.entries.push(entry);
	const custom = groupOrder === 'custom' ? (customGroups[group] ?? []) : [];
	const place = (key: string) => (custom.includes(key) ? custom.indexOf(key) : custom.length);
	return [...groups.values()]
		.sort((a, b) => {
			// Groups without a value (Uncategorised, No account) stay last unless placed by hand.
			const empty = Number(a.rank === LAST) - Number(b.rank === LAST);
			return place(a.key) - place(b.key) || empty || (groupOrder === 'descending' ? compare(b.rank, a.rank) : compare(a.rank, b.rank));
		})
		.map(({ rank: _, ...rest }) => rest);
}

/**
 * The rows of `held`, an earlier arrangement, in their groups and order, with
 * each entry's current values: a row stays put while someone edits it.
 * Entries `held` lacks join the group they belong to now. Groups themselves
 * follow `live`'s order.
 */
export function hold(live: readonly EntryGroup[], held: readonly EntryGroup[]): EntryGroup[] {
	const current = new Map(live.flatMap((group) => group.entries.map((entry) => [entry.id, entry])));
	const placed = new Set<string>();
	const groups = held.map((group) => ({
		...group,
		entries: group.entries.flatMap((old) => {
			const entry = current.get(old.id);
			if (entry) placed.add(entry.id);
			return entry ? [entry] : [];
		})
	}));
	for (const group of live)
		for (const entry of group.entries) {
			if (placed.has(entry.id)) continue;
			let target = groups.find((other) => other.key === group.key);
			if (!target) groups.push((target = { ...group, entries: [] }));
			target.entries.push(entry);
		}
	// Groups follow the current group order; one that only `held` still has stays after its held neighbour.
	const liveIndex = new Map(live.map((group, position) => [group.key, position]));
	let previous = -1;
	const place = new Map(
		groups.map((group) => {
			previous = liveIndex.get(group.key) ?? previous + 0.001;
			return [group.key, previous];
		})
	);
	return groups.filter((group) => group.entries.length).sort((a, b) => place.get(a.key)! - place.get(b.key)!);
}
