import type { Entry } from '../budget';
import type { Member } from '../household';

/** Zorgtoeslag and huurtoeslag the household is entitled to, as monthly income entries. */
export function benefitEntries(_list: readonly Entry[], _members: readonly Member[], _year: number): Entry[] {
	return [];
}
