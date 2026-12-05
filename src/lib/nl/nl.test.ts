import { describe, expect, it } from 'vitest';
import { type Entry, newEntry } from '../budget';
import { benefitEntries, huurtoeslag, zorgtoeslag } from './benefits';
import { breakdowns, incomeByMember, withNet } from './income';
import { incomeTax } from './tax';

// Expected values come from docs/research/nl-tax-and-toeslagen.md.
describe('Dutch tax and benefits', () => {
	// Proves: yearly net pay from gross matches the published 2026/2027 rates and credits (±€1).
	it.each([
		{ gross: 36_000, year: 2026, net: 31_342.25, why: 'bracket 1 only, labour credit in its flat part' },
		{ gross: 60_000, year: 2026, net: 44_093.53, why: 'bracket 2, both credits phasing out' },
		{ gross: 100_000, year: 2026, net: 62_710.89, why: 'top bracket, general credit gone' },
		{ gross: 60_000, year: 2027, net: 44_360.98, why: 'expected 2027 parameters' }
	])('nets $gross gross in $year ($why)', ({ gross, year, net }) => {
		expect(gross - incomeTax(gross, gross, year)).toBeCloseTo(net, -0.3);
	});

	// Proves: monthly zorgtoeslag matches the Dienst Toeslagen 2026 examples and stops at the income limit.
	it.each([
		{ income: 19_000, partner: false, monthly: 129, why: 'official example: single, maximum' },
		{ income: 33_200, partner: true, monthly: 207, why: 'couple above the threshold' },
		{ income: 41_000, partner: false, monthly: 0, why: 'single above the €40,857 limit' }
	])('zorgtoeslag for $income ($why)', ({ income, partner, monthly }) => {
		expect(zorgtoeslag({ income, partner, year: 2026 })).toBe(monthly);
	});

	// Proves: monthly huurtoeslag matches the three Dienst Toeslagen 2026 examples.
	it.each([
		{ rent: 600, size: 1, income: 22_000, youth: true, monthly: 295, why: 'Sem, 20: youth rent limit, part A only' },
		{ rent: 1_200, size: 3, income: 34_000, youth: false, monthly: 492, why: 'couple with child: all parts plus income correction' },
		{ rent: 710, size: 1, income: 29_000, youth: false, monthly: 307, why: 'Marina, 69: single above the income point' }
	])('huurtoeslag for $why', ({ rent, size, income, youth, monthly }) => {
		expect(huurtoeslag({ rent, size, income, youth, year: 2026 })).toBe(monthly);
	});
});

describe('income kinds in one household', () => {
	const entry = (tax: Entry['tax'], yearly: number, owner = 'mum'): Entry =>
		newEntry({ owner, tax, amount: yearly, every: 1, unit: 'year', date: '2026-05-01' });

	// Proves: tax for several income kinds matches docs/research/nl-other-income.md examples (2026, ±€1).
	it.each([
		{ entries: [entry('self', 15_600)], withheld: 0, self: 1_095.42, why: 'N1: nanny alone, tax 338.82 + Zvw 756.60' },
		{ entries: [entry('wage', 24_000), entry('self', 15_600)], withheld: 737.07, self: 6_137.38, why: 'N2: nanny on top of a wage' },
		{ entries: [entry('wajong', 22_301.57)], withheld: 3_934.81, self: 0, why: 'W1: Wajong 75% with the young disabled credit' }
	])('$why', ({ entries, withheld, self }) => {
		const income = incomeByMember(entries, 2026).get('mum')!;
		expect(income.withheldTax).toBeCloseTo(withheld, -0.3);
		expect(income.selfTax).toBeCloseTo(self, -0.3);
	});

	// Proves: wage, Wajong and self-filed work in one person owe the combined total of example C1 (tax 2,247.38 + Zvw 145.50).
	it('C1: wage, Wajong and nanny work together', () => {
		const income = incomeByMember([entry('wage', 12_000), entry('wajong', 8_000), entry('self', 3_000)], 2026).get('mum')!;
		expect(income.withheldTax + income.selfTax).toBeCloseTo(2_392.88, -0.3);
	});
});

describe('deductions before tax', () => {
	// Proves: a pension contribution lowers taxable income and is not paid out: €37,000 gross minus €1,000
	// pension is taxed like example 1's €36,000 (tax 4,657.75), so €31,342.25 reaches the bank (±€1).
	it('nets a wage after its pension contribution', () => {
		const wage = newEntry({ owner: 'me', tax: 'wage', amount: 37_000, deductions: [{ id: 'pension', label: 'Pension', amount: 1_000 }], every: 1, unit: 'year', date: '2026-01-25' });
		const [paid] = withNet([wage], 2026);
		expect(paid.amount).toBeCloseTo(31_342.25, -0.3);
	});
});

describe('once-a-year pay', () => {
	// Proves: holiday allowance doesn't lower the monthly salary's net: €3,000/month alone is research
	// example 1's €36,000 (net €31,342.25, so €2,611.85/month); the allowance takes the extra tax it adds.
	it('keeps monthly net pay as payroll withholds it', () => {
		const salary = newEntry({ owner: 'me', tax: 'wage', amount: 3_000, date: '2026-01-25' });
		const holiday = newEntry({ owner: 'me', tax: 'wage', amount: 2_880, every: 1, unit: 'year', date: '2026-05-25' });
		const split = breakdowns([salary, holiday], 2026);
		expect(split.get(salary.id)!.net).toBeCloseTo(2_611.85, -0.3);
		const yearlyTax = 12 * split.get(salary.id)!.tax + split.get(holiday.id)!.tax;
		expect(yearlyTax).toBeCloseTo(incomeTax(38_880, 38_880, 2026), 2);
	});
});

describe('payslip withholding', () => {
	// Proves: tax withheld typed from a payslip sets the net pay exactly, instead of the yearly estimate.
	it('uses the withheld amount from the payslip', () => {
		const salary = newEntry({
			owner: 'me',
			tax: 'wage',
			amount: 3_000,
			deductions: [{ id: 'pension', label: 'Pension', amount: 80 }],
			withheld: 250,
			date: '2026-11-24'
		});
		expect(breakdowns([salary], 2026).get(salary.id)!.net).toBeCloseTo(2_670, 2);
	});
});

describe('a business in the household', () => {
	// Proves: a business member gets no zorgtoeslag and is not counted in the home: Marina's official
	// huurtoeslag example (single, €29,000, rent €710 → €307) still holds with a business beside her.
	it('is left out of toeslagen', () => {
		const people = [
			{ id: 'marina', name: 'Marina' },
			{ id: 'shop', name: 'Shop', business: true }
		];
		const list = [
			newEntry({ owner: 'marina', tax: 'wage', amount: 29_000, every: 1, unit: 'year', date: '2026-01-25' }),
			newEntry({ owner: 'marina', purpose: 'Rent', amount: -710, date: '2026-01-01' })
		];
		const benefits = benefitEntries(list, people, 2026);
		expect(benefits.find((entry) => entry.purpose === 'Huurtoeslag')?.amount).toBe(307);
		expect(benefits.filter((entry) => entry.owner === 'shop')).toEqual([]);
	});

	// Proves: a member at another address, with their own rent and income, changes nothing about this
	// home's toeslagen and gets none calculated: Marina's official example still gives €307.
	it('leaves out a member who lives at another address', () => {
		const people = [
			{ id: 'marina', name: 'Marina' },
			{ id: 'sam', name: 'Sam', elsewhere: true }
		];
		const list = [
			newEntry({ owner: 'marina', tax: 'wage', amount: 29_000, every: 1, unit: 'year', date: '2026-01-25' }),
			newEntry({ owner: 'marina', purpose: 'Rent', amount: -710, date: '2026-01-01' }),
			newEntry({ owner: 'sam', tax: 'self', amount: 30_000, every: 1, unit: 'year', date: '2026-01-25' }),
			newEntry({ owner: 'sam', purpose: 'Rent', amount: -950, date: '2026-01-31' })
		];
		const benefits = benefitEntries(list, people, 2026);
		expect(benefits.find((entry) => entry.purpose === 'Huurtoeslag')?.amount).toBe(307);
		expect(benefits.filter((entry) => entry.owner === 'sam')).toEqual([]);
	});
});
