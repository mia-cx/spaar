import { persistentAtom } from '@nanostores/persistent';
import { computed } from 'nanostores';
import { BASE, loadedRates, type RateMode, rateOf } from './rates';

export const UNITS = ['day', 'week', 'month', 'year'] as const;
export type Unit = (typeof UNITS)[number];

/**
 * What the rest of the household sees of an entry: everything, or only a
 * total it is folded into (its own category, "Personal" or "Household").
 */
export const VISIBILITIES = {
	shared: 'Everything',
	category: 'Only its category total',
	personal: 'Only a personal total',
	household: 'Only a household total'
} as const;
export type Visibility = keyof typeof VISIBILITIES;

/** One recurring money movement: `amount` moves every `every` `unit`s, on the schedule through `date`. */
export interface Entry {
	id: string;
	/** The household member who added it. */
	owner: string;
	visibility: Visibility;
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
	/** ISO currency of `amount`, `deductions` and `parts`; unset means the household's default currency. */
	currency?: string;
	/** The bank account the money moves through, as the household names it. */
	account?: string;
	/** How income is taxed; unset means net. See TAX_KINDS. */
	tax?: TaxKind;
	/** Taken off a gross wage or benefit before tax, per payment, like a pension contribution or ANW-hiaat. Lowers taxable income and the net. */
	deductions?: Line[];
	/**
	 * Parts of an expense's total, per payment, like service costs billed with the rent. The rest of
	 * the total is the expense itself (for rent: the bare rent). Through the line helpers, a part
	 * that grows takes from the rest before it raises the total; one that shrinks lowers the total.
	 */
	parts?: Line[];
	/**
	 * An expense the owner is charged in full and shares with other members, by member id: each
	 * pays the owner back a percentage of every payment or a fixed amount per payment. The owner
	 * keeps the whole expense and receives the shares as income.
	 */
	shares?: Record<string, Share>;
	/** Tax withheld per payment as the payslip shows it, for gross income with tax withheld. Unset means the app calculates it. */
	withheld?: number;
	/** The amount is a typical figure the app filled in, until the owner changes or confirms it. */
	estimate?: boolean;
	/** Related entries were added for this one, so they are not added again. */
	relatedAdded?: boolean;
}

/**
 * The conflict group of every entry field, for sync: two devices editing different groups of one
 * entry both keep their edit; within a group the later edit wins. A new field must pick a group.
 */
export const ENTRY_GROUPS = {
	party: 'what',
	purpose: 'what',
	category: 'what',
	account: 'what',
	amount: 'money',
	currency: 'money',
	tax: 'money',
	deductions: 'money',
	parts: 'money',
	withheld: 'money',
	every: 'schedule',
	unit: 'schedule',
	date: 'schedule',
	owner: 'sharing',
	visibility: 'sharing',
	shares: 'sharing',
	estimate: 'flags',
	relatedAdded: 'flags'
} as const satisfies Record<Exclude<keyof Entry, 'id'>, string>;

/**
 * How an income entry is taxed (Dutch box 1):
 * - net: paid after tax, like most payslips; nothing to calculate.
 * - wage / benefit / wajong: gross, with tax withheld by the employer or UWV; the budget counts the calculated net.
 *   Benefits get no labour tax credit; Wajong adds the young disabled persons' credit.
 * - self: gross, the earner files and pays the tax, like a nanny under the home-services scheme;
 *   the budget keeps the gross and adds a monthly amount to set aside for tax.
 * - untaxed: child benefit, allowances, gifts, refunds.
 */
export const TAX_KINDS = {
	net: 'Net, already taxed',
	wage: 'Gross wage, tax withheld',
	benefit: 'Gross benefit, tax withheld',
	wajong: 'Gross Wajong, tax withheld',
	self: 'Gross, I pay the tax',
	untaxed: 'Not taxed'
} as const;
export type TaxKind = keyof typeof TAX_KINDS;

/** A named amount inside an entry, per payment: a deduction before tax, or a part of an expense. */
export interface Line {
	id: string;
	label: string;
	/** Positive: how much is taken off. */
	amount: number;
}

export const lineTotal = (lines: readonly Line[] | undefined) => (lines ?? []).reduce((sum, line) => sum + line.amount, 0);
export const deductionTotal = (entry: Pick<Entry, 'deductions'>) => lineTotal(entry.deductions);

/** Rent itself, by purpose or category: its parts (service costs and the like) are not rent. */
/** One member's part of a shared expense: a percentage of each payment, or a fixed amount per payment. */
export interface Share {
	value: number;
	unit: 'percent' | 'amount';
}

/** Rent the member is charged themselves; a share paid back to whoever pays the rent is not rent. */
export const isRent = (entry: Entry) =>
	entry.amount < 0 &&
	/\b(rent|huur)\b/i.test(`${entry.purpose} ${entry.category}`) &&
	!/service/i.test(entry.purpose) &&
	!entry.id.startsWith(SHARE);

export type EntryFields = Partial<Omit<Entry, 'id'>>;
export type Frequency = Pick<Entry, 'every' | 'unit'>;

/** Id prefix of entries the app works out (tax, benefits, private totals) rather than stores; nobody edits them. */
export const DERIVED = 'derived:';
/** Id prefix of the calculated entries a shared expense creates. */
export const SHARE = `${DERIVED}share:`;
export const isDerived = (entry: Entry) => entry.id.startsWith(DERIVED);

export const UNCATEGORISED = 'Uncategorised';

/** Today as YYYY-MM-DD in local time. */
export const today = () => {
	const now = new Date();
	return `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}-${String(now.getDate()).padStart(2, '0')}`;
};

export const newEntry = (fields: EntryFields & Pick<Entry, 'owner'>): Entry => ({
	id: crypto.randomUUID(),
	visibility: 'shared',
	party: '',
	purpose: '',
	amount: 0,
	every: 1,
	unit: 'month',
	date: today(),
	category: '',
	...fields
});

/** Every entry of every household member as the budget stands today, persisted to localStorage. */
export const currentEntries = persistentAtom<Entry[]>('budget:entries', [], {
	encode: JSON.stringify,
	// Older entries miss fields added since: owner and visibility, and `deductions`, which replaced a single `deduction`.
	decode: (raw) =>
		(JSON.parse(raw) as (Partial<Entry> & { deduction?: number })[]).map(({ deduction, ...entry }): Entry => ({
			...newEntry({ owner: '' }),
			...(deduction ? { deductions: [{ id: crypto.randomUUID(), label: 'Before tax', amount: deduction }] } : {}),
			...entry
		}))
});

/** Which budget the app shows and edits: today's, or a projection of a future situation. */
export type Environment = 'current' | 'projected';
export const environment = persistentAtom<Environment>('budget:environment', 'current');

/**
 * How the projected budget differs from the current one: entries it changes
 * or adds, in full by id, and ids it removes. Entries it leaves alone follow
 * the current budget.
 */
export interface Projection {
	changed: Record<string, Entry>;
	removed: string[];
}
const NO_PROJECTION: Projection = { changed: {}, removed: [] };
export const projection = persistentAtom<Projection>('budget:projection', NO_PROJECTION, {
	encode: JSON.stringify,
	decode: JSON.parse
});

/** `current` with `projection`'s changes applied. */
export function project(current: readonly Entry[], { changed, removed }: Projection): Entry[] {
	const gone = new Set(removed);
	const known = new Set(current.map((entry) => entry.id));
	return [
		...current.filter((entry) => !gone.has(entry.id)).map((entry) => changed[entry.id] ?? entry),
		...Object.values(changed).filter((entry) => !known.has(entry.id))
	];
}

/** The projection that turns `current` into `projected`. */
export function projectionOf(current: readonly Entry[], projected: readonly Entry[]): Projection {
	const before = new Map(current.map((entry) => [entry.id, entry]));
	const changed: Record<string, Entry> = {};
	for (const entry of projected) {
		const was = before.get(entry.id);
		if (entry !== was && JSON.stringify(entry) !== JSON.stringify(was)) changed[entry.id] = entry;
	}
	const kept = new Set(projected.map((entry) => entry.id));
	return { changed, removed: current.filter((entry) => !kept.has(entry.id)).map((entry) => entry.id) };
}

/** The entries of the budget being shown: today's, or the projected ones. Change them with `setEntries`. */
export const entries = computed([currentEntries, projection, environment], (current, changes, shown) =>
	shown === 'projected' ? project(current, changes) : current
);

/** Replaces the entries of the budget being shown: today's, or the projection's differences from them. */
export function setEntries(list: Entry[]) {
	if (environment.get() === 'projected') projection.set(projectionOf(currentEntries.get(), list));
	else currentEntries.set(list);
}

/** The part of `changes` that concerns `owner`'s entries, and the rest. */
function splitProjection(current: readonly Entry[], { changed, removed }: Projection, owner: string) {
	const ownerOf = new Map(current.map((entry) => [entry.id, entry.owner]));
	const theirs = (id: string) => (changed[id]?.owner ?? ownerOf.get(id)) === owner;
	const pick = (keep: boolean): Projection => ({
		changed: Object.fromEntries(Object.entries(changed).filter(([id]) => theirs(id) === keep)),
		removed: removed.filter((id) => theirs(id) === keep)
	});
	return { theirs: pick(true), others: pick(false) };
}

/** The projection's changes to `owner`'s entries, for their backup. */
export const projectionFor = (owner: string) => splitProjection(currentEntries.get(), projection.get(), owner).theirs;

/** Replaces `owner`'s projected changes with `part`, as restored from a backup; others' stay. */
export function setProjectionFor(owner: string, part: Projection) {
	const { others } = splitProjection(currentEntries.get(), projection.get(), owner);
	projection.set({ changed: { ...others.changed, ...part.changed }, removed: [...others.removed, ...part.removed] });
}

/** How many of the projection's changes concern `owner`'s entries. */
export const projectedChanges = ({ changed, removed }: Projection, current: readonly Entry[], owner: string) => {
	const { theirs } = splitProjection(current, { changed, removed }, owner);
	return Object.keys(theirs.changed).length + theirs.removed.length;
};

/** Makes `owner`'s projected changes part of today's budget; everyone else's stay projected. */
export function adoptProjection(owner: string) {
	const { theirs, others } = splitProjection(currentEntries.get(), projection.get(), owner);
	currentEntries.set(project(currentEntries.get(), theirs));
	projection.set(others);
}

/** Throws away `owner`'s projected changes: their projected budget is today's again. */
export function discardProjection(owner: string) {
	projection.set(splitProjection(currentEntries.get(), projection.get(), owner).others);
}

export const addEntries = (added: Entry[]) => setEntries([...entries.get(), ...added]);

export const updateEntry = (id: string, fields: EntryFields) =>
	setEntries(entries.get().map((entry) => (entry.id === id ? { ...entry, ...fields } : entry)));

export const removeEntries = (ids: ReadonlySet<string>) =>
	setEntries(entries.get().filter((entry) => !ids.has(entry.id)));

/** What each member pays the owner back per payment, in the entry's currency; empty unless it is a shared expense. */
export function sharesOf(entry: Pick<Entry, 'amount' | 'owner' | 'shares'>): [member: string, amount: number][] {
	if (entry.amount >= 0) return [];
	return Object.entries(entry.shares ?? {}).flatMap(([member, { value, unit }]): [string, number][] => {
		const amount = unit === 'percent' ? (Math.abs(entry.amount) * value) / 100 : value;
		return member !== entry.owner && amount > 0 ? [[member, amount]] : [];
	});
}

export const categoryOf = (entry: Entry) => entry.category.trim() || UNCATEGORISED;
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

/** How many months one repeat takes: 12 for yearly, about 0.23 for weekly. */
export const monthsBetween = ({ every, unit }: Frequency) => every * MONTHS_PER_UNIT[unit];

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

/** Per viewer: the currency the budget is shown in, and which exchange rate converts into it. */
export const moneySettings = persistentAtom<{ display: string; rates: RateMode }>(
	'budget:money',
	{ display: BASE, rates: 'latest' },
	{ encode: JSON.stringify, decode: JSON.parse }
);

/** The currency amounts are shown in: the chosen one once its rate is known, euros until then. */
export const displayCurrency = computed([moneySettings, loadedRates], ({ display, rates }, loaded) =>
	rateOf(display, rates, loaded) === undefined ? BASE : display
);

const formatters = new Map<string, Intl.NumberFormat>();
const formatter = (currency: string, compact: boolean) => {
	const key = `${currency}:${compact}`;
	if (!formatters.has(key))
		formatters.set(
			key,
			new Intl.NumberFormat(undefined, { style: 'currency', currency, ...(compact && { notation: 'compact', maximumFractionDigits: 1 }) })
		);
	return formatters.get(key)!;
};

/** Formats an amount in the display currency (or `currency`). */
export const formatMoney = (amount: number, currency = displayCurrency.get()) => formatter(currency, false).format(amount);
export const formatCompact = (amount: number, currency = displayCurrency.get()) => formatter(currency, true).format(amount);
export const formatSigned = (amount: number, currency = displayCurrency.get()) =>
	(amount > 0 ? '+' : '') + formatMoney(amount, currency);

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

/** Which list of lines inside an entry: deductions before tax, or parts of an expense. */
export type LineField = 'deductions' | 'parts';

const linesOf = (entryId: string, field: LineField) => entries.get().find((candidate) => candidate.id === entryId)?.[field] ?? [];

const cents = (amount: number) => Math.round(amount * 100) / 100;

/**
 * Replaces an entry's deductions or parts. Deductions come off a gross wage
 * that stays as it is. Parts and the rest add up to an expense's total: a
 * part that grows takes from the rest until it is used up and only then
 * raises the total; a part that shrinks or goes lowers the total and leaves
 * the rest as it was.
 */
function setLines(entryId: string, field: LineField, lines: Line[]) {
	const entry = entries.get().find((candidate) => candidate.id === entryId);
	if (!entry) return;
	if (field === 'deductions') return updateEntry(entryId, { deductions: lines });
	const total = Math.abs(entry.amount);
	const before = lineTotal(entry.parts);
	const after = lineTotal(lines);
	const next = after >= before ? Math.max(total, after) : total - (before - after);
	updateEntry(entryId, { parts: lines, amount: -cents(next) });
}

/** Adds an empty line to an entry's deductions or parts and returns its id. */
export function addLine(entryId: string, field: LineField): string {
	const id = crypto.randomUUID();
	setLines(entryId, field, [...linesOf(entryId, field), { id, label: '', amount: 0 }]);
	return id;
}

export const updateLine = (entryId: string, field: LineField, id: string, fields: Partial<Omit<Line, 'id'>>) =>
	setLines(entryId, field, linesOf(entryId, field).map((line) => (line.id === id ? { ...line, ...fields } : line)));

export const removeLine = (entryId: string, field: LineField, id: string) =>
	setLines(entryId, field, linesOf(entryId, field).filter((line) => line.id !== id));
