import { persistentAtom } from '@nanostores/persistent';
import { computed } from 'nanostores';

export const UNITS = ['day', 'week', 'month', 'year'] as const;
export type Unit = (typeof UNITS)[number];

/** One recurring money movement: `amount` moves every `every` `unit`s, on the schedule through `date`. */
export interface Entry {
	id: string;
	/** Who receives the money, or who pays it when the amount is income. */
	party: string;
	purpose: string;
	/** Signed: negative is money out, positive is money in. */
	amount: number;
	every: number;
	unit: Unit;
	/** Any day it is paid (YYYY-MM-DD); the schedule repeats from there in both directions. */
	date: string;
	category: string;
}

export type Frequency = Pick<Entry, 'every' | 'unit'>;

export const CURRENCY = 'EUR';
export const UNCATEGORISED = 'Uncategorised';

/** The whole budget, persisted to localStorage. */
export const entries = persistentAtom<Entry[]>('budget:entries', [], {
	encode: JSON.stringify,
	decode: JSON.parse
});

/** Today as YYYY-MM-DD in local time. */
export const today = () => {
	const now = new Date();
	return `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}-${String(now.getDate()).padStart(2, '0')}`;
};

export const newEntry = (fields: Partial<Omit<Entry, 'id'>> = {}): Entry => ({
	id: crypto.randomUUID(),
	party: '',
	purpose: '',
	amount: 0,
	every: 1,
	unit: 'month',
	date: today(),
	category: '',
	...fields
});

export const addEntries = (added: Entry[]) => entries.set([...entries.get(), ...added]);

export const updateEntry = (id: string, fields: Partial<Omit<Entry, 'id'>>) =>
	entries.set(entries.get().map((entry) => (entry.id === id ? { ...entry, ...fields } : entry)));

export const removeEntries = (ids: ReadonlySet<string>) =>
	entries.set(entries.get().filter((entry) => !ids.has(entry.id)));

export const categoryOf = (entry: Entry) => entry.category.trim() || UNCATEGORISED;

/** Every category in first-use order, so colours stay put as entries change. */
export const categories = computed(entries, (list) => [...new Set(list.map((entry) => entry.category.trim()).filter(Boolean))]);

/** Periods an amount can be spread over, in months. */
export const PERIODS = {
	day: 12 / 365.25,
	week: 12 / 52.1775,
	month: 1,
	quarter: 3,
	year: 12
} as const;
export type Period = keyof typeof PERIODS;

const MONTHS_PER_UNIT: Record<Unit, number> = { day: PERIODS.day, week: PERIODS.week, month: 1, year: 12 };

/** An entry's signed amount spread evenly over `period`: a yearly €120 is €10 per month. */
export const spread = ({ amount, every, unit }: Entry, period: Period = 'month') =>
	(amount / (every * MONTHS_PER_UNIT[unit])) * PERIODS[period];

export interface CategoryTotal {
	name: string;
	/** Unsigned, spread per month. */
	amount: number;
	entries: Entry[];
}

/** Income and spending per category, spread per month, largest first. */
export function totalsByCategory(list: readonly Entry[]) {
	const group = (direction: 'in' | 'out') => {
		const byName = new Map<string, CategoryTotal>();
		for (const entry of list) {
			if (entry.amount === 0 || (entry.amount > 0) !== (direction === 'in')) continue;
			const name = categoryOf(entry);
			const total = byName.get(name) ?? { name, amount: 0, entries: [] };
			total.amount += Math.abs(spread(entry));
			total.entries.push(entry);
			byName.set(name, total);
		}
		return [...byName.values()].sort((a, b) => b.amount - a.amount);
	};
	const income = group('in');
	const spending = group('out');
	const sum = (totals: CategoryTotal[]) => totals.reduce((total, { amount }) => total + amount, 0);
	return { income, spending, totalIn: sum(income), totalOut: sum(spending) };
}

export const totals = computed(entries, totalsByCategory);

const money = new Intl.NumberFormat(undefined, { style: 'currency', currency: CURRENCY });
const compactMoney = new Intl.NumberFormat(undefined, {
	style: 'currency',
	currency: CURRENCY,
	notation: 'compact',
	maximumFractionDigits: 1
});
export const formatMoney = (amount: number) => money.format(amount);
export const formatCompact = (amount: number) => compactMoney.format(amount);
export const formatSigned = (amount: number) => (amount > 0 ? '+' : '') + money.format(amount);

const NAMED_FREQUENCIES: Record<string, Frequency> = {
	daily: { every: 1, unit: 'day' },
	weekly: { every: 1, unit: 'week' },
	biweekly: { every: 2, unit: 'week' },
	fortnightly: { every: 2, unit: 'week' },
	monthly: { every: 1, unit: 'month' },
	quarterly: { every: 3, unit: 'month' },
	yearly: { every: 1, unit: 'year' },
	annually: { every: 1, unit: 'year' }
};

/**
 * Reads a frequency the way a person says it: "monthly", "quarterly",
 * "every 2 weeks", "every year". Returns undefined when it can't.
 */
export function parseFrequency(text: string): Frequency | undefined {
	const normalised = text.trim().toLowerCase();
	if (normalised in NAMED_FREQUENCIES) return NAMED_FREQUENCIES[normalised];
	const match = /^(?:every\s+)?(\d+)?\s*(day|week|month|year)s?$/.exec(normalised);
	if (!match) return undefined;
	const every = Number(match[1] ?? 1);
	return every > 0 ? { every, unit: match[2] as Unit } : undefined;
}

export const describeFrequency = ({ every, unit }: Frequency) =>
	every === 1 ? `every ${unit}` : `every ${every} ${unit}s`;
