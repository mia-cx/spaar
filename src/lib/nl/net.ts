import { type Entry, spread } from '../budget';
import { netIncome } from './tax';

/** Each member's yearly gross employment income, from their entries marked gross. */
export function grossByMember(list: readonly Entry[]): Map<string, number> {
	const totals = new Map<string, number>();
	for (const entry of list) {
		if (!entry.gross || entry.amount <= 0) continue;
		totals.set(entry.owner, (totals.get(entry.owner) ?? 0) + spread(entry, 'year'));
	}
	return totals;
}

/**
 * Replaces every gross amount with its share of the owner's net: tax is
 * worked out on the member's whole yearly gross, then split over their gross
 * entries in proportion, so salary and holiday allowance net out together.
 */
export function withNet(list: readonly Entry[], year: number): Entry[] {
	const ratios = new Map(
		[...grossByMember(list)].map(([owner, gross]) => [owner, gross ? netIncome(gross, year) / gross : 1])
	);
	return list.map((entry) =>
		entry.gross && entry.amount > 0 ? { ...entry, amount: entry.amount * (ratios.get(entry.owner) ?? 1) } : entry
	);
}
