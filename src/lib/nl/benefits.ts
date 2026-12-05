/**
 * Zorgtoeslag and huurtoeslag, as the Dienst Toeslagen calculation sheets
 * work them out. Parameters, sources and status per year:
 * docs/research/nl-tax-and-toeslagen.md (sections 3-5).
 *
 * Assumes every member is an insured adult of 21 or older, and that the
 * household's savings stay under the vermogensgrens.
 */
import { DERIVED, type Entry, isRent, lineTotal, newEntry, spread } from '../budget';
import type { Member } from '../household';
import { incomeByMember } from './income';

/** The parameters for `year`: its own when known, else the nearest known year's. */
function forYear<T>(table: Record<number, T>, year: number): T {
	const known = Object.keys(table).map(Number).sort((a, b) => a - b);
	return table[known.includes(year) ? year : year < known[0] ? known[0] : known.at(-1)!];
}

interface ZorgtoeslagYear {
	/** Standaardpremie per insured adult per year. */
	standardPremium: number;
	/** Drempelinkomen. */
	threshold: number;
	/** Share of the threshold everyone pays themselves, without and with a toeslagpartner. */
	baseRate: { single: number; partner: number };
	/** Share of income above the threshold. */
	aboveRate: number;
	/** Highest toetsingsinkomen that still gets anything. */
	limit: { single: number; partner: number };
}

/** 2026 official; 2027 standaardpremie official, the rest derived or draft (see research). */
const ZORGTOESLAG: Record<number, ZorgtoeslagYear> = {
	2026: {
		standardPremium: 2_119,
		threshold: 29_736,
		baseRate: { single: 0.01912, partner: 0.04289 },
		aboveRate: 0.1373,
		limit: { single: 40_857, partner: 51_142 }
	},
	2027: {
		standardPremium: 2_286,
		threshold: 30_910,
		baseRate: { single: 0.0193, partner: 0.04307 },
		aboveRate: 0.1376,
		limit: { single: 43_017, partner: 54_290 }
	}
};

/** Monthly zorgtoeslag in whole euros for a yearly toetsingsinkomen, alone or with a toeslagpartner. */
export function zorgtoeslag({ income, partner, year }: { income: number; partner: boolean; year: number }): number {
	const params = forYear(ZORGTOESLAG, year);
	if (income > (partner ? params.limit.partner : params.limit.single)) return 0;
	const ownShare =
		(partner ? params.baseRate.partner : params.baseRate.single) * params.threshold +
		Math.max(0, params.aboveRate * (income - params.threshold));
	const yearly = (partner ? 2 : 1) * params.standardPremium - ownShare;
	return Math.max(0, Math.floor(yearly / 12));
}

interface HuurtoeslagYear {
	/** Highest rent counted: for households with someone 21+, and for under-21 households. */
	rentLimit: { adult: number; youth: number };
	/** Kwaliteitskortingsgrens: rent up to here is covered fully above the base rent. */
	qualityLimit: number;
	/** Aftoppingsgrens for 1-2 and 3+ person households. */
	cap: { small: number; large: number };
	/** Basishuur: the rent everyone pays themselves, for 1 and 2+ persons. */
	baseRent: { single: number; multi: number };
	/** Yearly income above which the toeslag shrinks, and by what share, for 1 and 2+ persons. */
	incomePoint: { single: number; multi: number };
	taper: { single: number; multi: number };
}

/** 2026 official. 2027's base rent and taper are unpublished, so 2027 uses 2026 throughout. */
const HUURTOESLAG: Record<number, HuurtoeslagYear> = {
	2026: {
		rentLimit: { adult: 932.93, youth: 498.2 },
		qualityLimit: 498.2,
		cap: { small: 713.02, large: 764.14 },
		baseRent: { single: 202.52, multi: 200.71 },
		incomePoint: { single: 23_425, multi: 31_500 },
		taper: { single: 0.27, multi: 0.22 }
	}
};

/**
 * Monthly huurtoeslag in whole euros, from the kale huur per month, the number
 * of people in the home, their combined yearly toetsingsinkomen, and whether
 * everyone is under 21.
 */
export function huurtoeslag({
	rent,
	size,
	income,
	youth = false,
	year
}: {
	rent: number;
	size: number;
	income: number;
	youth?: boolean;
	year: number;
}): number {
	const params = forYear(HUURTOESLAG, year);
	const single = size === 1;
	const counted = Math.min(rent, youth ? params.rentLimit.youth : params.rentLimit.adult);
	const base = single ? params.baseRent.single : params.baseRent.multi;
	if (counted <= base) return 0;
	const full = Math.min(counted, params.qualityLimit) - base;
	if (youth) return Math.floor(full);
	const cap = size <= 2 ? params.cap.small : params.cap.large;
	const partial = 0.65 * Math.max(0, Math.min(counted, cap) - params.qualityLimit) + 0.4 * Math.max(0, counted - cap);
	const point = single ? params.incomePoint.single : params.incomePoint.multi;
	const taper = single ? params.taper.single : params.taper.multi;
	const reduction = (Math.max(0, Math.max(0, income) - point) * taper) / 12;
	return Math.max(0, Math.floor(full + partial - reduction));
}


const BENEFIT = `${DERIVED}benefit:`;

/** True for a toeslag the app calculated. */
export const isBenefit = (entry: Entry) => entry.id.startsWith(BENEFIT);

const benefitEntry = (owner: string, purpose: string, monthly: number, year: number): Entry => ({
	...newEntry({
		owner,
		visibility: 'shared',
		party: 'Dienst Toeslagen',
		purpose,
		category: 'Benefits',
		amount: monthly,
		tax: 'untaxed',
		date: `${year}-01-20`
	}),
	id: `${BENEFIT}${purpose}:${owner}`
});

/**
 * The zorgtoeslag and huurtoeslag the household is entitled to, as monthly
 * income entries. Zorgtoeslag goes to each member, or once to a member and
 * their toeslagpartner together. Huurtoeslag goes to whoever pays the rent,
 * counting everyone's income, as all adults at the address count. Businesses,
 * and members who live at another address, are left out of both.
 */
export function benefitEntries(list: readonly Entry[], members: readonly Member[], year: number): Entry[] {
	const incomes = incomeByMember(list, year);
	const incomeOf = (id: string) => incomes.get(id)?.assessable ?? 0;
	// Businesses are not people, and members elsewhere have their own home and housemates: neither counts here.
	const people = members.filter((member) => !member.business && !member.elsewhere);
	const known = new Set(people.map((member) => member.id));
	const entries: Entry[] = [];

	const done = new Set<string>();
	for (const member of people) {
		if (done.has(member.id)) continue;
		const partner = member.partner && known.has(member.partner) ? member.partner : undefined;
		done.add(member.id);
		if (partner) done.add(partner);
		const amount = zorgtoeslag({ income: incomeOf(member.id) + (partner ? incomeOf(partner) : 0), partner: Boolean(partner), year });
		if (amount) entries.push(benefitEntry(member.id, 'Zorgtoeslag', amount, year));
	}

	// Only the bare rent (kale huur) counts: a rent entry's parts, like service costs, do not.
	const rents = list.filter((entry) => isRent(entry) && known.has(entry.owner));
	const rent = rents.reduce((sum, entry) => sum + spread({ ...entry, amount: Math.abs(entry.amount) - lineTotal(entry.parts) }), 0);
	if (rent > 0) {
		const amount = huurtoeslag({
			rent,
			size: people.length,
			income: people.reduce((sum, member) => sum + incomeOf(member.id), 0),
			year
		});
		if (amount) entries.push(benefitEntry(rents[0].owner, 'Huurtoeslag', amount, year));
	}
	return entries;
}
