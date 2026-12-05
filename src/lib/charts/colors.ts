import { categoryOf, type Entry, totalsByCategory } from '../budget';

export const SERIES_SLOTS = 7;
export const OTHER = 'Other';

/**
 * Colours for spending categories. Up to seven get their own colour; past
 * that, the six largest keep one and the rest fold into "Other". Colours go
 * in first-use order, so a category keeps its colour while the set holds.
 */
export function seriesFor(list: readonly Entry[]) {
	const bySize = totalsByCategory(list).spending.map(({ name }) => name);
	const kept = new Set(bySize.length > SERIES_SLOTS ? bySize.slice(0, SERIES_SLOTS - 1) : bySize);
	const shown = [...new Set(list.filter((entry) => entry.amount < 0).map(categoryOf))].filter((name) => kept.has(name));
	const series = (name: string) => (kept.has(name) ? name : OTHER);
	const color = (name: string) => {
		const slot = shown.indexOf(name);
		return slot === -1 ? 'var(--color-series-other)' : `var(--color-series-${slot + 1})`;
	};
	const legend = bySize.length > shown.length ? [...shown, OTHER] : shown;
	return { series, color, legend };
}

export type Series = ReturnType<typeof seriesFor>;
