import { describe, expect, it } from 'vitest';
import { huurtoeslag, zorgtoeslag } from './benefits';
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
