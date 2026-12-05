/**
 * Dutch box 1 income tax, for budgeting: the yearly tax on a yearly gross, as
 * the final assessment settles it. Payroll withholding differs per payslip
 * (holiday allowance is withheld at a special rate) but evens out over the
 * year. Assumes someone below state pension age with no deductions.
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

/**
 * Box 1 tax and national insurance on `gross`, minus the general tax credit,
 * the labour tax credit over `labour` (the part earned by working: wages,
 * self-filed work, profit) and, for Wajong recipients, the young disabled
 * persons' credit. Never below zero.
 */
export function incomeTax(gross: number, labour: number, year: number, wajong = false): number {
	const params = taxYear(year);
	const tax = piecewise(gross, params.brackets);
	const generalCredit = Math.max(0, piecewise(gross, params.generalCredit.steps, params.generalCredit.max));
	const labourCredit = Math.max(0, piecewise(labour, params.labourCredit));
	return Math.max(0, tax - generalCredit - labourCredit - (wajong ? params.youngDisabledCredit : 0));
}

/**
 * The income-based Zvw contribution someone pays by assessment on `assessed`
 * income (self-filed work, profit). Income whose Zvw the employer or UWV
 * already covers (`covered`) uses up the yearly cap first.
 */
export function zvwContribution(assessed: number, covered: number, year: number): number {
	const { zvw } = taxYear(year);
	return zvw.rate * Math.max(0, Math.min(assessed, zvw.cap - covered));
}

/**
 * The extra gross that leaves `net` after tax on top of `base` gross: used to
 * estimate the gross behind income someone entered as net. Treats it as earned
 * by working.
 */
export function grossUp(net: number, base: { gross: number; labour: number }, year: number): number {
	const taxOn = (extra: number) => incomeTax(base.gross + extra, base.labour + extra, year);
	const netOf = (extra: number) => extra - (taxOn(extra) - taxOn(0));
	let low = net;
	let high = net * 3;
	for (let step = 0; step < 50; step++) {
		const middle = (low + high) / 2;
		if (netOf(middle) < net) low = middle;
		else high = middle;
	}
	return (low + high) / 2;
}
