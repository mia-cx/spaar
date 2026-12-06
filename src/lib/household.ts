import { persistentAtom } from '@nanostores/persistent';
import { computed } from 'nanostores';
import {
	categoryOf,
	currentEntries,
	DERIVED,
	displayCurrency,
	type Entry,
	entries,
	moneySettings,
	newEntry,
	SHARE,
	sharesOf,
	spread,
	totalsByCategory
} from './budget';
import { benefitEntries } from './nl/benefits';
import { type Breakdown, breakdowns, withNet } from './nl/income';
import { BASE, convert, loadedRates } from './rates';
import { checkPin, createPinLock, type PinLock } from './pin';

export interface Member {
	id: string;
	name: string;
	/** Toeslagpartner: their incomes count together for benefits. */
	partner?: string;
	/** A business, like a sole proprietorship, kept beside the people: no toeslagen, not part of the home. */
	business?: boolean;
	/** Lives at another address: left out of this home's toeslagen, so their own toeslagen are entered as income. */
	elsewhere?: boolean;
	/** Set when the member protects themselves with a PIN. */
	pin?: PinLock;
}

const json = { encode: JSON.stringify, decode: JSON.parse };

export const members = persistentAtom<Member[]>('budget:members', [], json);

export const memberNames = computed(members, (list) => new Map(list.map((member) => [member.id, member.name])));

/** The member using the app on this device. */
export const me = persistentAtom<string>('budget:me', '');

/** Household-wide choices. `benefits` adds the zorgtoeslag and huurtoeslag the household is entitled to. */
export const householdSettings = persistentAtom<{ benefits: boolean; currency?: string }>('budget:household', { benefits: false }, json);

/** The currency entries are in unless they name their own. */
export const defaultCurrency = computed(householdSettings, (settings) => settings.currency ?? BASE);

/** True while the current member sits behind their PIN: the app shows only the lock screen. */
export const locked = persistentAtom<boolean>('budget:locked', false, json);

const memberById = (id: string) => members.get().find((member) => member.id === id);

export function addMember(name: string): Member {
	const member = { id: crypto.randomUUID(), name };
	members.set([...members.get(), member]);
	return member;
}

const updateMember = (id: string, fields: Partial<Member>) =>
	members.set(members.get().map((member) => (member.id === id ? { ...member, ...fields } : member)));

export const setBusiness = (id: string, business: boolean) => updateMember(id, { business: business || undefined });

export const setElsewhere = (id: string, elsewhere: boolean) => updateMember(id, { elsewhere: elsewhere || undefined });

export const renameMember = (id: string, name: string) => updateMember(id, { name });

/**
 * Makes `id` the current member. A member with a PIN opens only with it;
 * returns false when the PIN is missing or wrong.
 */
export async function switchMember(id: string, pin = ''): Promise<boolean> {
	const member = memberById(id);
	if (!member) return false;
	if (member.pin && !(id === me.get() && !locked.get()) && !(await checkPin(member.pin, pin))) return false;
	me.set(id);
	locked.set(false);
	return true;
}

/** Puts the current member behind their PIN until someone enters it or switches to another member. */
export const lock = () => locked.set(Boolean(memberById(me.get())?.pin));

/** Sets, changes (`pin`) or removes (`undefined`) the current member's PIN; an existing PIN must be confirmed. */
export async function setPin(pin: string | undefined, currentPin = ''): Promise<boolean> {
	const member = memberById(me.get());
	if (!member) return false;
	if (member.pin && !(await checkPin(member.pin, currentPin))) return false;
	updateMember(member.id, { pin: pin === undefined ? undefined : await createPinLock(pin) });
	return true;
}

/** Shows `id` as the current member, behind their PIN when they have one. */
function openAs(id: string) {
	me.set(id);
	locked.set(Boolean(memberById(id)?.pin));
}

/** Takes the household's members from another device, staying with the same member if they are among them. */
export function adoptMembers(list: Member[]) {
	members.set(list);
	if (list.length && !memberById(me.get())) openAs(list[0]!.id);
}

/** Removes a member who owns no entries, today or in the projection. */
export function removeMember(id: string) {
	if ([...currentEntries.get(), ...entries.get()].some((entry) => entry.owner === id)) return;
	members.set(members.get().filter((member) => member.id !== id));
	if (me.get() === id && members.get().length) openAs(members.get()[0].id);
}

export const findMember = (name: string) =>
	members.get().find((member) => member.name.trim().toLowerCase() === name.trim().toLowerCase());

/** Makes sure someone is using the app and every entry has a known owner. Run once at start. */
export function ensureHousehold() {
	if (!members.get().length) me.set(addMember('Me').id);
	if (!memberById(me.get())) openAs(members.get()[0].id);
	const known = new Set(members.get().map((member) => member.id));
	if (currentEntries.get().every((entry) => known.has(entry.owner))) return;
	currentEntries.set(currentEntries.get().map((entry) => (known.has(entry.owner) ? entry : { ...entry, owner: me.get() })));
}

/** Members see, and may correct, their own entries and every shared entry. */
export const canEdit = (entry: Entry, viewer: string) => entry.owner === viewer || entry.visibility === 'shared';

const AGGREGATE = `${DERIVED}private:`;

/** True for the stand-in entry that carries a member's private total. */
export const isAggregate = (entry: Entry) => entry.id.startsWith(AGGREGATE);

/**
 * What `viewer` sees of the household: their own and all shared entries in
 * full, and other members' private entries only as one total per member and
 * label. Each total is spread over every day of the year, so neither the size
 * nor the date of a single private payment shows in any view.
 */
export function visibleTo(list: readonly Entry[], viewer: string): Entry[] {
	const visible: Entry[] = [];
	const folded = new Map<string, Entry>();
	for (const entry of list) {
		if (canEdit(entry, viewer)) {
			visible.push(entry);
			continue;
		}
		if (!entry.amount) continue;
		const label =
			entry.visibility === 'category' ? categoryOf(entry) : entry.visibility === 'personal' ? 'Personal' : 'Household';
		const id = `${AGGREGATE}${entry.owner}:${label}:${entry.amount > 0 ? 'in' : 'out'}`;
		const total =
			folded.get(id) ??
			newEntry({ owner: entry.owner, visibility: entry.visibility, category: label, unit: 'day', date: '2000-01-01' });
		folded.set(id, { ...total, id, amount: total.amount + spread(entry, 'day') });
	}
	return [...visible, ...folded.values()];
}

/** The year whose tax and benefit rules apply: this calendar year. */
export const taxYear = () => new Date().getFullYear();

/** How many euros one unit of each entry's currency is worth under the viewer's rate choice; missing while its rate is unknown. */
const euroFactors = computed([entries, defaultCurrency, moneySettings, loadedRates], (list, source, money, rates) => {
	const factors = new Map<string, number>();
	for (const entry of list) {
		const factor = convert(1, entry.currency ?? source, BASE, money.rates, rates);
		if (factor !== undefined) factors.set(entry.id, factor);
	}
	return factors;
});

/** Currencies some entry uses whose exchange rate has not loaded; their entries are left out of the budget. */
export const missingCurrencies = computed([entries, defaultCurrency, euroFactors], (list, source, factors) => [
	...new Set(list.filter((entry) => !factors.has(entry.id)).map((entry) => entry.currency ?? source))
]);

/**
 * The money a shared expense moves between members, in its own currency:
 * per member, an expense paid to the owner and the same amount coming back
 * to the owner as income. The owner keeps the expense in full. Members who
 * no longer exist share nothing.
 */
export function shareEntries(entry: Entry, names: ReadonlyMap<string, string>): Entry[] {
	const what = entry.purpose || entry.party || 'shared expense';
	const owner = names.get(entry.owner) ?? 'Someone';
	return sharesOf(entry)
		.filter(([member]) => names.has(member))
		.flatMap(([member, amount]) => {
			const base = { ...entry, parts: undefined, shares: undefined, estimate: entry.estimate };
			return [
				{ ...base, id: `${SHARE}${entry.id}:${member}:pays`, owner: member, party: owner, purpose: `Share of ${what} to ${owner}`, amount: -amount },
				{
					...base,
					id: `${SHARE}${entry.id}:${member}:repays`,
					party: names.get(member)!,
					purpose: `Share of ${what} from ${names.get(member)}`,
					category: 'Contributions',
					tax: 'untaxed' as const,
					amount
				}
			];
		});
}

/** Entries in euros, the currency Dutch tax and benefit rules work in, with the money shared expenses move. */
const euroEntries = computed([entries, euroFactors, memberNames], (list, factors, names) =>
	list.flatMap((entry) => {
		const factor = factors.get(entry.id);
		if (factor === undefined) return [];
		const scale = (lines: Entry['deductions']) => lines?.map((line) => ({ ...line, amount: line.amount * factor }));
		return [
			{
				...entry,
				amount: entry.amount * factor,
				deductions: scale(entry.deductions),
				parts: scale(entry.parts),
				withheld: entry.withheld === undefined ? undefined : entry.withheld * factor
			},
			...shareEntries(entry, names).map((share) => ({ ...share, amount: share.amount * factor }))
		];
	})
);

/** Euros to the display currency. */
const displayFactor = computed([displayCurrency, moneySettings, loadedRates], (display, money, rates) =>
	convert(1, BASE, display, money.rates, rates) ?? 1
);

/**
 * Every entry as the budget counts it, in the display currency: gross
 * salaries as their calculated net, plus the benefits the household is
 * entitled to. Tax and benefits are worked out in euros first.
 */
export const budgetEntries = computed([euroEntries, members, householdSettings, displayFactor], (list, people, settings, factor) => {
	const year = taxYear();
	const netted = withNet(list, year);
	const all = settings.benefits ? [...netted, ...benefitEntries(list, people, year)] : netted;
	return all.map((entry) => ({ ...entry, amount: entry.amount * factor }));
});

/** Net amounts by entry id, for showing a gross entry's net beside it. */
export const netById = computed(budgetEntries, (list) => new Map(list.map((entry) => [entry.id, entry])));

/**
 * How each payment of gross income splits into deductions, tax and net, by
 * entry id, in the entry's own currency; `toDisplay` converts it for display.
 */
export const breakdownById = computed([euroEntries, euroFactors, displayFactor], (list, factors, display) => {
	const inOwn = new Map<string, Breakdown & { toDisplay: number }>();
	for (const [id, split] of breakdowns(list, taxYear())) {
		const toEuro = factors.get(id) ?? 1;
		inOwn.set(id, {
			deductions: split.deductions / toEuro,
			tax: split.tax / toEuro,
			estimatedTax: split.estimatedTax / toEuro,
			net: split.net / toEuro,
			toDisplay: toEuro * display
		});
	}
	return inOwn;
});

/** What the current member sees; nothing while they are locked. */
export const visibleEntries = computed([budgetEntries, me, locked], (list, viewer, isLocked) =>
	isLocked ? [] : visibleTo(list, viewer)
);

/** Entries the current member added; the entries page lists only these. */
export const myEntries = computed([entries, me, locked], (list, viewer, isLocked) =>
	isLocked ? [] : list.filter((entry) => entry.owner === viewer)
);

export const totals = computed(visibleEntries, totalsByCategory);

/** Account names in use, for suggestions while typing. */
export const accounts = computed(visibleEntries, (list) => [
	...new Set(list.map((entry) => entry.account?.trim()).filter((account): account is string => Boolean(account)))
]);

/** Categories in first-use order, for suggestions while typing. */
export const categories = computed(visibleEntries, (list) => [
	...new Set(list.filter((entry) => !isAggregate(entry)).map((entry) => entry.category.trim()).filter(Boolean))
]);


/** Makes `a` and `b` each other's toeslagpartner, or clears `a`'s partner when `b` is undefined. */
export function setPartner(a: string, b: string | undefined) {
	const previous = new Set([a, b, memberById(a)?.partner, b ? memberById(b)?.partner : undefined]);
	members.set(
		members.get().map((member) => {
			if (member.id === a) return { ...member, partner: b };
			if (member.id === b) return { ...member, partner: a };
			return previous.has(member.id) || previous.has(member.partner) ? { ...member, partner: undefined } : member;
		})
	);
}
