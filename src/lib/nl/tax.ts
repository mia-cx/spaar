/**
 * Dutch income tax on employment income, for budgeting: the yearly net of a
 * yearly gross, as the final assessment would settle it. Payroll withholding
 * differs per payslip (holiday allowance is withheld at a special rate), but
 * evens out over the year. Assumes someone below state pension age, with the
 * tax credits applied at one employer and no deductions.
 *
 * Parameters and sources: docs/research/nl-tax-and-toeslagen.md.
 */
import { TAX_YEARS, type TaxYear } from './years';

/** A piecewise-linear schedule: each step starts at `from` and adds `rate` per euro above it. */
export interface Step {
	from: number;
	rate: number;
}

/** Sums a piecewise-linear schedule at `income`, starting from `base`. */
export function piecewise(income: number, steps: readonly Step[], base = 0): number {
	let total = base;
	steps.forEach((step, index) => {
		const to = steps[index + 1]?.from ?? Number.POSITIVE_INFINITY;
		if (income > step.from) total += (Math.min(income, to) - step.from) * step.rate;
	});
	return total;
}

/** The tax year to use for `year`: itself when known, else the nearest known one. */
export function taxYear(year: number): TaxYear & { year: number } {
	const known = Object.keys(TAX_YEARS).map(Number).sort((a, b) => a - b);
	const chosen = known.includes(year) ? year : year < known[0] ? known[0] : known.at(-1)!;
	return { ...TAX_YEARS[chosen], year: chosen };
}

/** Box 1 tax and national insurance on `gross`, minus the general and labour tax credits, never below zero. */
export function incomeTax(gross: number, year: number): number {
	const params = taxYear(year);
	const tax = piecewise(gross, params.brackets);
	const generalCredit = Math.max(0, piecewise(gross, params.generalCredit.steps, params.generalCredit.max));
	const labourCredit = Math.max(0, piecewise(gross, params.labourCredit));
	return Math.max(0, tax - generalCredit - labourCredit);
}

export const netIncome = (gross: number, year: number) => gross - incomeTax(gross, year);
