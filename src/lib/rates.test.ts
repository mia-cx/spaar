import { describe, expect, it } from 'vitest';
import { convert } from './rates';

const daysAgo = (days: number) => new Date(Date.now() - days * 86_400_000).toISOString().slice(0, 10);

describe('currency conversion', () => {
	// Rates are units of a currency per euro, as the ECB publishes them.
	const rates = {
		USD: [
			{ date: daysAgo(200), rate: 1.5 },
			{ date: daysAgo(5), rate: 1.0 }
		],
		GBP: [{ date: daysAgo(5), rate: 0.8 }]
	};

	// Proves: amounts convert through the euro at the rate choice the viewer picked.
	it.each([
		{ amount: 100, from: 'USD', to: 'EUR', mode: 'latest', result: 100, why: 'latest rate only' },
		{ amount: 125, from: 'USD', to: 'EUR', mode: 'year', result: 100, why: 'year average of 1.5 and 1.0 is 1.25' },
		{ amount: 100, from: 'USD', to: 'EUR', mode: 'month', result: 100, why: '30-day average skips the 200-day-old rate' },
		{ amount: 100, from: 'USD', to: 'GBP', mode: 'latest', result: 80, why: 'cross rate via the euro' },
		{ amount: 50, from: 'EUR', to: 'EUR', mode: 'latest', result: 50, why: 'same currency' }
	] as const)('$why', ({ amount, from, to, mode, result }) => {
		expect(convert(amount, from, to, mode, rates)).toBeCloseTo(result, 6);
	});

	// Proves: a currency without rates yields no number, so it can't silently count as euros.
	it('gives nothing for a currency without rates', () => {
		expect(convert(100, 'JPY', 'EUR', 'latest', rates)).toBeUndefined();
	});
});
