import { DERIVED, deductionTotal, type Entry, newEntry, spread, type TaxKind } from '../budget';
import { grossUp, incomeTax, zvwContribution } from './tax';

/** A member's yearly box 1 picture, from their income entries. Sources: docs/research/nl-other-income.md. */
export interface MemberIncome {
	/** Yearly taxable income per tax kind (gross minus deductions before tax); `net` holds income entered after tax. */
	byKind: Record<Exclude<TaxKind, 'untaxed'>, number>;
	/** Tax on the income the employer or UWV withholds from: wages, benefits and Wajong on their own. */
	withheldTax: number;
	/**
	 * The withheld income paid regularly (not once a year) and the tax on it alone,
	 * as payroll's normal table withholds it. Once-a-year payments (holiday allowance,
	 * a 13th month) take the rest, like payroll's special rate.
	 */
	regular: { taxable: number; tax: number };
	/**
	 * What self-filed income adds on assessment: the extra income tax it causes
	 * on top of the withheld income, plus the Zvw contribution on it.
	 */
	selfTax: number;
	/** Estimated taxable income, including income entered as net: the toetsingsinkomen for toeslagen. */
	assessable: number;
}

export const isWithheld = (entry: Entry) => entry.tax === 'wage' || entry.tax === 'benefit' || entry.tax === 'wajong';

/** Paid once a year or less often, like holiday allowance or a 13th month: payroll taxes it at the special rate. */
const isOnceAYear = (entry: Entry) => entry.every * (entry.unit === 'year' ? 12 : entry.unit === 'month' ? 1 : 0) >= 12;

/** Yearly taxable income of an entry: deductions before tax (pension) only apply to withheld income. */
const taxable = (entry: Entry) =>
	spread({ ...entry, amount: entry.amount - (isWithheld(entry) ? deductionTotal(entry) : 0) }, 'year');

const emptyKinds = (): MemberIncome['byKind'] => ({ net: 0, wage: 0, benefit: 0, wajong: 0, self: 0 });

/** Every member's yearly income and tax, by member id. */
export function incomeByMember(list: readonly Entry[], year: number): Map<string, MemberIncome> {
	const kinds = new Map<string, MemberIncome['byKind']>();
	const regular = new Map<string, { taxable: number; wage: number }>();
	for (const entry of list) {
		if (entry.amount <= 0 || entry.tax === 'untaxed') continue;
		const sum = kinds.get(entry.owner) ?? emptyKinds();
		sum[entry.tax ?? 'net'] += taxable(entry);
		kinds.set(entry.owner, sum);
		if (!isWithheld(entry) || isOnceAYear(entry)) continue;
		const part = regular.get(entry.owner) ?? { taxable: 0, wage: 0 };
		part.taxable += taxable(entry);
		if (entry.tax === 'wage') part.wage += taxable(entry);
		regular.set(entry.owner, part);
	}
	return new Map(
		[...kinds].map(([owner, byKind]) => {
			const { wage, benefit, wajong, self, net } = byKind;
			const isWajong = wajong > 0;
			const withheld = wage + benefit + wajong;
			const gross = withheld + self;
			const labour = wage + self;
			const withheldTax = incomeTax(withheld, wage, year, isWajong);
			const selfTax = self ? incomeTax(gross, labour, year, isWajong) - withheldTax + zvwContribution(self, withheld, year) : 0;
			const assessable = gross + (net ? grossUp(net, { gross, labour }, year) : 0);
			const part = regular.get(owner) ?? { taxable: 0, wage: 0 };
			const regularTax = { taxable: part.taxable, tax: incomeTax(part.taxable, part.wage, year, isWajong) };
			return [owner, { byKind, withheldTax, regular: regularTax, selfTax, assessable }];
		})
	);
}

/** How one payment of gross income splits: deductions before tax, tax, and what is left. */
export interface Breakdown {
	deductions: number;
	/** Withheld tax, or for self-filed income the tax and Zvw to set aside. */
	tax: number;
	/** The tax the yearly rules give, whatever the payslip says. */
	estimatedTax: number;
	net: number;
}

/**
 * Per payment of every gross income entry (wage, benefit, Wajong, self-filed),
 * by entry id. Regular withheld pay carries the tax on regular pay alone, like
 * payroll; once-a-year payments share the extra tax they add on top; self-filed
 * income shares the tax and Zvw it adds on assessment.
 */
export function breakdowns(list: readonly Entry[], year: number): Map<string, Breakdown> {
	const incomes = incomeByMember(list, year);
	const result = new Map<string, Breakdown>();
	for (const entry of list) {
		const income = incomes.get(entry.owner);
		if (!income || entry.amount <= 0 || !(isWithheld(entry) || entry.tax === 'self')) continue;
		const deductions = isWithheld(entry) ? deductionTotal(entry) : 0;
		const base = entry.amount - deductions;
		const { wage, benefit, wajong, self } = income.byKind;
		const { regular } = income;
		const rate = !isWithheld(entry)
			? income.selfTax / self
			: isOnceAYear(entry)
				? (income.withheldTax - regular.tax) / (wage + benefit + wajong - regular.taxable)
				: regular.tax / regular.taxable;
		// A payslip's actual withholding beats the yearly estimate for what reaches the bank.
		const tax = isWithheld(entry) && entry.withheld !== undefined ? entry.withheld : base * rate;
		result.set(entry.id, { deductions, tax, estimatedTax: base * rate, net: base - tax });
	}
	return result;
}

/**
 * The entries as the budget counts them. Withheld income (wage, benefit,
 * Wajong) becomes what is paid out: minus its deductions before tax, minus
 * its share of the tax on it. Self-filed income stays gross, and its owner
 * gets a monthly "Tax to set aside" entry for what it adds on assessment, as
 * visible as the income it is for.
 */
export function withNet(list: readonly Entry[], year: number): Entry[] {
	const incomes = incomeByMember(list, year);
	const split = breakdowns(list, year);
	const netted = list.map((entry) => (isWithheld(entry) && split.has(entry.id) ? { ...entry, amount: split.get(entry.id)!.net } : entry));
	const setAside = [...incomes]
		.filter(([, income]) => income.selfTax > 0)
		.map(([owner, income]) => ({
			...newEntry({
				owner,
				visibility: list.some((entry) => entry.owner === owner && entry.tax === 'self' && entry.visibility !== 'shared')
					? 'category'
					: 'shared',
				party: 'Belastingdienst',
				purpose: 'Tax to set aside',
				category: 'Taxes',
				amount: -income.selfTax / 12,
				date: `${year}-01-28`
			}),
			id: `${DERIVED}tax:${owner}`
		}));
	return [...netted, ...setAside];
}
