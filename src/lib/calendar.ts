import { categoryOf, type Entry } from './budget';

const DAY = 86_400_000;
const WEEK = 7 * DAY;

const daysInMonth = (year: number, month: number) => new Date(Date.UTC(year, month + 1, 0)).getUTCDate();

/** UTC timestamps of every payment `entry` makes in `year`, following its schedule through `entry.date`. */
export function occurrences(entry: Entry, year: number): number[] {
	const [anchorYear, anchorMonth, anchorDay] = entry.date.split('-').map(Number);
	if (!anchorYear) return [];
	const found: number[] = [];

	if (entry.unit === 'day' || entry.unit === 'week') {
		const step = entry.every * (entry.unit === 'week' ? WEEK : DAY);
		const anchor = Date.UTC(anchorYear, anchorMonth - 1, anchorDay);
		const start = Date.UTC(year, 0, 1);
		const end = Date.UTC(year + 1, 0, 1);
		for (let t = anchor + Math.ceil((start - anchor) / step) * step; t < end; t += step) found.push(t);
		return found;
	}

	const stepMonths = entry.every * (entry.unit === 'year' ? 12 : 1);
	const anchorIndex = anchorYear * 12 + anchorMonth - 1;
	for (let month = 0; month < 12; month++) {
		const offset = year * 12 + month - anchorIndex;
		if (((offset % stepMonths) + stepMonths) % stepMonths !== 0) continue;
		found.push(Date.UTC(year, month, Math.min(anchorDay, daysInMonth(year, month))));
	}
	return found;
}

export interface Payment {
	entry: Entry;
	at: number;
}

/** Monday on or before 1 January, where week 0 of the year's week buckets starts. */
const firstMonday = (year: number) => {
	const jan1 = Date.UTC(year, 0, 1);
	return jan1 - ((new Date(jan1).getUTCDay() + 6) % 7) * DAY;
};

/**
 * Everything that actually happens in `year`, by date: totals per month and
 * per week (weeks start on Monday), per-category month grids, and the running
 * balance day by day.
 */
export function yearView(list: readonly Entry[], year: number) {
	const payments: Payment[] = list
		.flatMap((entry) => occurrences(entry, year).map((at) => ({ entry, at })))
		.sort((a, b) => a.at - b.at);

	const start = Date.UTC(year, 0, 1);
	const days = Math.round((Date.UTC(year + 1, 0, 1) - start) / DAY);
	const monday = firstMonday(year);
	const weekCount = Math.ceil((Date.UTC(year + 1, 0, 1) - monday) / WEEK);

	const months = Array.from({ length: 12 }, () => ({ in: 0, out: 0, byCategory: new Map<string, number>() }));
	const weeks = Array.from({ length: weekCount }, (_, index) => ({ start: monday + index * WEEK, in: 0, out: 0 }));
	/** Signed totals per category per month, split by direction so refunds don't hide costs. */
	const grid = { in: new Map<string, number[]>(), out: new Map<string, number[]>() };
	const dailyNet = new Array<number>(days).fill(0);

	for (const { entry, at } of payments) {
		const month = new Date(at).getUTCMonth();
		const direction = entry.amount < 0 ? 'out' : 'in';
		const size = Math.abs(entry.amount);
		const category = categoryOf(entry);
		months[month][direction] += size;
		weeks[Math.floor((at - monday) / WEEK)][direction] += size;
		if (direction === 'out') months[month].byCategory.set(category, (months[month].byCategory.get(category) ?? 0) + size);
		const row = grid[direction].get(category) ?? new Array<number>(12).fill(0);
		row[month] += entry.amount;
		grid[direction].set(category, row);
		dailyNet[Math.round((at - start) / DAY)] += entry.amount;
	}

	let running = 0;
	const balance = dailyNet.map((net, day) => ({ at: start + day * DAY, value: (running += net) }));

	return { year, payments, months, weeks, grid, balance };
}

export type YearView = ReturnType<typeof yearView>;

export const MONTH_NAMES = Array.from({ length: 12 }, (_, month) =>
	new Date(Date.UTC(2000, month, 1)).toLocaleDateString(undefined, { month: 'short', timeZone: 'UTC' })
);

export const formatDay = (at: number) =>
	new Date(at).toLocaleDateString(undefined, { day: 'numeric', month: 'short', timeZone: 'UTC' });
