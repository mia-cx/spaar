import { atom } from 'nanostores';
import { addEntries, type Entry, type EntryFields, entries, newEntry, removeEntries, spread, type TaxKind } from './budget';

/** An entry that usually comes with another one, with a typical Dutch amount as an estimate. */
interface Companion {
	purpose: string;
	category: string;
	/** Typical amount per payment, negative for money out. */
	amount: number | ((source: Entry) => number);
	frequency: Pick<Entry, 'every' | 'unit'>;
	/** How companion income is taxed. */
	tax?: TaxKind;
	/** Month (1-12) and day it usually falls on; defaults to the source's date. */
	on?: [month: number, day: number];
	/** Skips the companion when the member already has an entry matching this. */
	exists: RegExp;
	/** Taxed like the source and paid by the same party, like holiday allowance with a salary. */
	likeSource?: boolean;
}

interface Rule {
	/** What the source's purpose or category says. */
	when: RegExp;
	direction: 'in' | 'out';
	companions: Companion[];
}

const MONTHLY = { every: 1, unit: 'month' } as const;
const QUARTERLY = { every: 3, unit: 'month' } as const;
const YEARLY = { every: 1, unit: 'year' } as const;

/** Statutory minimum holiday allowance: 8% of the year's salary, usually paid in May. */
const HOLIDAY_ALLOWANCE_RATE = 0.08;

const energy: Companion = { purpose: 'Energy (gas & electricity)', category: 'Utilities', amount: -150, frequency: MONTHLY, exists: /energ|gas|electric|stroom|elektr/i };
const water: Companion = { purpose: 'Water', category: 'Utilities', amount: -25, frequency: MONTHLY, exists: /water(?!schap)|drinkwater/i };
const internet: Companion = { purpose: 'Internet', category: 'Utilities', amount: -45, frequency: MONTHLY, exists: /internet|wifi|glasvezel|fibre|fiber/i };
const municipalTaxes: Companion = { purpose: 'Municipal taxes', category: 'Housing', amount: -500, frequency: YEARLY, on: [3, 1], exists: /gemeente|municipal|afval|riool|ozb/i };
const waterBoard: Companion = { purpose: 'Water board tax', category: 'Housing', amount: -150, frequency: YEARLY, on: [3, 1], exists: /waterschap|water board/i };
const contents: Companion = { purpose: 'Contents insurance', category: 'Insurance', amount: -10, frequency: MONTHLY, exists: /inboedel|contents/i };

/** Rules in the order they are checked; a source can match several. */
const RULES: Rule[] = [
	{
		when: /salar|salaris|\bloon\b|wage|paycheck|income from work/i,
		direction: 'in',
		companions: [
			{
				purpose: 'Holiday allowance',
				category: 'Salary',
				amount: (source) => Math.round(spread(source, 'year') * HOLIDAY_ALLOWANCE_RATE),
				frequency: YEARLY,
				on: [5, 25],
				exists: /vakantiegeld|holiday (pay|allowance)|vacation pay/i,
				likeSource: true
			}
		]
	},
	{
		when: /\b(rent|huur)\b/i,
		direction: 'out',
		companions: [
			{ purpose: 'Service costs', category: 'Housing', amount: -50, frequency: MONTHLY, exists: /service/i },
			energy,
			water,
			internet,
			municipalTaxes,
			waterBoard,
			contents
		]
	},
	{
		when: /hypothe|mortgage/i,
		direction: 'out',
		companions: [
			energy,
			water,
			internet,
			{ ...municipalTaxes, amount: -900, exists: /gemeente|municipal|ozb/i },
			{ ...waterBoard, amount: -250 },
			{ purpose: 'Home insurance', category: 'Insurance', amount: -25, frequency: MONTHLY, exists: /opstal|home insurance|woonverzekering/i },
			contents,
			{ purpose: 'Home maintenance', category: 'Housing', amount: -150, frequency: MONTHLY, exists: /onderhoud|maintenance|vve/i }
		]
	},
	{
		when: /zorgverzekering|health insurance/i,
		direction: 'out',
		companions: [
			// The 2026 statutory deductible; budget for using all of it.
			{ purpose: 'Health deductible (eigen risico)', category: 'Insurance', amount: -385, frequency: YEARLY, on: [12, 1], exists: /eigen risico|deductible/i }
		]
	},
	{
		when: /\b(car|auto)\b(?!.*lease)/i,
		direction: 'out',
		companions: [
			{ purpose: 'Car insurance', category: 'Transport', amount: -70, frequency: MONTHLY, exists: /autoverzekering|car insurance/i },
			{ purpose: 'Road tax', category: 'Transport', amount: -180, frequency: QUARTERLY, exists: /wegenbelasting|motorrijtuig|road tax/i },
			{ purpose: 'Fuel', category: 'Transport', amount: -150, frequency: MONTHLY, exists: /fuel|brandstof|benzine|diesel|tank|laden|charging/i },
			{ purpose: 'Car maintenance', category: 'Transport', amount: -600, frequency: YEARLY, exists: /apk|onderhoud auto|car maintenance|garage/i }
		]
	},
	{
		when: /\b(dog|hond)\b/i,
		direction: 'out',
		companions: [
			{ purpose: 'Pet food', category: 'Pets', amount: -40, frequency: MONTHLY, exists: /voer|pet food|dog food/i },
			{ purpose: 'Vet', category: 'Pets', amount: -300, frequency: YEARLY, exists: /vet|dierenarts/i },
			{ purpose: 'Dog tax', category: 'Pets', amount: -110, frequency: YEARLY, on: [3, 1], exists: /hondenbelasting|dog tax/i }
		]
	},
	{
		when: /\b(cat|kat|poes)\b/i,
		direction: 'out',
		companions: [
			{ purpose: 'Pet food', category: 'Pets', amount: -30, frequency: MONTHLY, exists: /voer|pet food|cat food/i },
			{ purpose: 'Vet', category: 'Pets', amount: -250, frequency: YEARLY, exists: /vet|dierenarts/i }
		]
	},
	{
		when: /kinderopvang|daycare|childcare|creche/i,
		direction: 'out',
		companions: [
			{ purpose: 'Child benefit (kinderbijslag)', category: 'Benefits', amount: 300, tax: 'untaxed', frequency: QUARTERLY, on: [1, 1], exists: /kinderbijslag|child benefit/i }
		]
	},
	{
		when: /e-?bike|fiets|bicycle/i,
		direction: 'out',
		companions: [
			{ purpose: 'Bike insurance', category: 'Transport', amount: -10, frequency: MONTHLY, exists: /fietsverzekering|bike insurance/i },
			{ purpose: 'Bike maintenance', category: 'Transport', amount: -150, frequency: YEARLY, exists: /fietsenmaker|bike maintenance|bike service/i }
		]
	}
];

const describe = (entry: Entry) => `${entry.purpose} ${entry.category}`;

const dateFor = (source: Entry, on?: [number, number]) =>
	on ? `${source.date.slice(0, 4)}-${String(on[0]).padStart(2, '0')}-${String(on[1]).padStart(2, '0')}` : source.date;

/** The entries the last automatic addition created, so it can be undone. */
export const lastRelated = atom<{ source: string; ids: string[] } | undefined>();

/**
 * Adds the entries that usually come with `id`, once per entry: holiday
 * allowance with a salary, utilities and local taxes with rent, and so on.
 * Skips anything the owner already has. Returns what it added.
 */
export function addRelated(id: string): Entry[] {
	const source = entries.get().find((entry) => entry.id === id);
	if (!source || source.relatedAdded || !source.amount) return [];
	const direction = source.amount > 0 ? 'in' : 'out';
	const rules = RULES.filter((rule) => rule.direction === direction && rule.when.test(describe(source)));
	if (!rules.length) return [];

	// The source counts too: "Car insurance" adds road tax and fuel, not a second car insurance.
	const own = entries.get().filter((entry) => entry.owner === source.owner);
	const seen = new Set<string>();
	const added = rules
		.flatMap((rule) => rule.companions)
		.filter((companion) => {
			if (seen.has(companion.purpose) || own.some((entry) => companion.exists.test(describe(entry)))) return false;
			seen.add(companion.purpose);
			return true;
		})
		.map((companion) => {
			const fields: EntryFields = {
				party: companion.likeSource ? source.party : '',
				purpose: companion.purpose,
				category: companion.category,
				amount: typeof companion.amount === 'function' ? companion.amount(source) : companion.amount,
				...companion.frequency,
				date: dateFor(source, companion.on),
				visibility: source.visibility,
				tax: companion.likeSource ? source.tax : companion.tax,
				estimate: true,
				relatedAdded: true
			};
			return newEntry({ ...fields, owner: source.owner });
		});

	entries.set(entries.get().map((entry) => (entry.id === id ? { ...entry, relatedAdded: true } : entry)));
	if (!added.length) return [];
	addEntries(added);
	lastRelated.set({ source: source.purpose || source.category, ids: added.map((entry) => entry.id) });
	return added;
}

export function undoRelated() {
	const last = lastRelated.get();
	if (last) removeEntries(new Set(last.ids));
	lastRelated.set(undefined);
}
