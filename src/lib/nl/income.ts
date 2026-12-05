import { DERIVED, type Entry, newEntry, spread, type TaxKind } from '../budget';
import { grossUp, incomeTax, zvwContribution } from './tax';

/** A member's yearly box 1 picture, from their income entries. Sources: docs/research/nl-other-income.md. */
export interface MemberIncome {
	/** Yearly taxable income per tax kind (gross minus deductions before tax); `net` holds income entered after tax. */
	byKind: Record<Exclude<TaxKind, 'untaxed'>, number>;
	/** Tax on the income the employer or UWV withholds from: wages, benefits and Wajong on their own. */
	withheldTax: number;
	/**
	 * What self-filed income adds on assessment: the extra income tax it causes
	 * on top of the withheld income, plus the Zvw contribution on it.
	 */
	selfTax: number;
	/** Estimated taxable income, including income entered as net: the toetsingsinkomen for toeslagen. */
	assessable: number;
}

const isWithheld = (entry: Entry) => entry.tax === 'wage' || entry.tax === 'benefit' || entry.tax === 'wajong';

/** Yearly taxable income of an entry: deductions before tax (pension) only apply to withheld income. */
const taxable = (entry: Entry) =>
	spread({ ...entry, amount: entry.amount - (isWithheld(entry) ? (entry.deduction ?? 0) : 0) }, 'year');

const emptyKinds = (): MemberIncome['byKind'] => ({ net: 0, wage: 0, benefit: 0, wajong: 0, self: 0 });

/** Every member's yearly income and tax, by member id. */
export function incomeByMember(list: readonly Entry[], year: number): Map<string, MemberIncome> {
	const kinds = new Map<string, MemberIncome['byKind']>();
	for (const entry of list) {
		if (entry.amount <= 0 || entry.tax === 'untaxed') continue;
		const sum = kinds.get(entry.owner) ?? emptyKinds();
		sum[entry.tax ?? 'net'] += taxable(entry);
		kinds.set(entry.owner, sum);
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
			return [owner, { byKind, withheldTax, selfTax, assessable }];
		})
	);
}

/**
 * The entries as the budget counts them. Withheld income (wage, benefit,
 * Wajong) becomes what is paid out: minus its deductions before tax, minus
 * its share of the tax on it. Self-filed income stays
 * gross, and its owner gets a monthly "Tax to set aside" entry for what it
 * adds on assessment, as visible as the income it is for.
 */
export function withNet(list: readonly Entry[], year: number): Entry[] {
	const incomes = incomeByMember(list, year);
	const netted = list.map((entry) => {
		const income = incomes.get(entry.owner);
		if (!income || entry.amount <= 0 || !isWithheld(entry)) return entry;
		const { wage, benefit, wajong } = income.byKind;
		const afterDeduction = entry.amount - (entry.deduction ?? 0);
		return { ...entry, amount: afterDeduction * (1 - income.withheldTax / (wage + benefit + wajong)) };
	});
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
