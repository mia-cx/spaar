import { DERIVED, type Entry, newEntry, spread } from '../budget';
import { grossUp, incomeTax } from './tax';

/** A member's yearly box 1 picture, from their income entries. */
export interface MemberIncome {
	/** Gross income whose tax this app calculates: wages, benefits and self-filed income. */
	gross: number;
	/** The part of `gross` earned by working, for the labour tax credit. */
	labour: number;
	/** Yearly tax on `gross`. */
	tax: number;
	/** Self-filed gross, whose tax the member pays themselves. */
	self: number;
	/** Estimated taxable income including income entered as net: the toetsingsinkomen for benefits. */
	assessable: number;
}

const yearly = (entry: Entry) => spread(entry, 'year');

/** Every member's yearly income and tax, by member id. */
export function incomeByMember(list: readonly Entry[], year: number): Map<string, MemberIncome> {
	const sums = new Map<string, { wage: number; benefit: number; self: number; net: number }>();
	for (const entry of list) {
		if (entry.amount <= 0 || entry.tax === 'untaxed') continue;
		const sum = sums.get(entry.owner) ?? { wage: 0, benefit: 0, self: 0, net: 0 };
		sum[entry.tax ?? 'net'] += yearly(entry);
		sums.set(entry.owner, sum);
	}
	return new Map(
		[...sums].map(([owner, { wage, benefit, self, net }]) => {
			const gross = wage + benefit + self;
			const labour = wage + self;
			const assessable = gross + (net ? grossUp(net, { gross, labour }, year) : 0);
			return [owner, { gross, labour, tax: gross ? incomeTax(gross, labour, year) : 0, self, assessable }];
		})
	);
}

/**
 * The entries as the budget counts them. Wages and benefits with tax withheld
 * become their net share: tax is worked out on the member's whole yearly
 * income, then split over their gross entries in proportion. Self-filed
 * income stays gross, and the member gets a monthly "Tax to set aside" entry
 * for its share of the tax.
 */
export function withNet(list: readonly Entry[], year: number): Entry[] {
	const incomes = incomeByMember(list, year);
	const netted = list.map((entry) => {
		const income = incomes.get(entry.owner);
		if (!income?.gross || entry.amount <= 0 || (entry.tax !== 'wage' && entry.tax !== 'benefit')) return entry;
		return { ...entry, amount: entry.amount * (1 - income.tax / income.gross) };
	});
	const setAside = [...incomes]
		.filter(([, income]) => income.self && income.tax)
		.map(([owner, income]) =>
			newEntry({
				owner,
				// As visible as the income it is for: shared only when all of it is shared.
				visibility: list.some((entry) => entry.owner === owner && entry.tax === 'self' && entry.visibility !== 'shared')
					? 'category'
					: 'shared',
				party: 'Belastingdienst',
				purpose: 'Tax to set aside',
				category: 'Taxes',
				amount: -((income.tax * income.self) / income.gross) / 12,
				date: `${year}-01-28`
			})
		)
		.map((entry) => ({ ...entry, id: `${DERIVED}tax:${entry.owner}` }));
	return [...netted, ...setAside];
}
