import { persistentAtom } from '@nanostores/persistent';
import type { Period } from './budget';
import type { Arrangement } from './grouping';

export type Mode = 'average' | 'calendar';

export interface ViewSettings {
	/** "average" spreads every amount evenly; "calendar" shows what lands in each month. */
	mode: Mode;
	/** Columns shown side by side in average mode. */
	periods: Period[];
	share: boolean;
}

/** Column widths in px set by dragging a header edge, by column key. Unset columns use their default. */
export const columnWidths = persistentAtom<Record<string, number>>('budget:columns', {}, {
	encode: JSON.stringify,
	decode: JSON.parse
});

export const setColumnWidth = (key: string, width: number | undefined) => {
	const { [key]: _, ...rest } = columnWidths.get();
	columnWidths.set(width === undefined ? rest : { ...rest, [key]: width });
};

/** The entries table's column order and hidden columns, by key. Keys missing from `order` keep their default place at the end. */
export const columnLayout = persistentAtom<{ order: string[]; hidden: string[] }>(
	'budget:column-layout',
	{ order: [], hidden: [] },
	{ encode: JSON.stringify, decode: JSON.parse }
);

/** `columns` in the saved order, each marked hidden or not. */
export function arrange<T extends { key: string }>(columns: readonly T[], layout: { order: string[]; hidden: string[] }) {
	const rank = (key: string) => {
		const index = layout.order.indexOf(key);
		return index === -1 ? layout.order.length + columns.findIndex((column) => column.key === key) : index;
	};
	return [...columns]
		.sort((a, b) => rank(a.key) - rank(b.key))
		.map((column) => ({ ...column, hidden: layout.hidden.includes(column.key) }));
}

/** Moves column `key` to `index` within `keys`, the current full order. */
export function moveColumn(keys: readonly string[], key: string, index: number) {
	const order = keys.filter((other) => other !== key);
	order.splice(Math.max(0, Math.min(index, order.length)), 0, key);
	columnLayout.set({ ...columnLayout.get(), order });
}

export function toggleColumn(key: string) {
	const { hidden, ...rest } = columnLayout.get();
	columnLayout.set({ ...rest, hidden: hidden.includes(key) ? hidden.filter((other) => other !== key) : [...hidden, key] });
}

/** Restores the default columns: order, visibility and widths. */
export function resetColumns() {
	columnLayout.set({ order: [], hidden: [] });
	columnWidths.set({});
}

/** How the entries table groups and sorts its rows, and which groups are folded shut (as "group:key"). */
const ENTRIES_VIEW: Arrangement & { collapsed: string[] } = {
	group: 'none',
	sort: 'none',
	descending: false,
	groupOrder: 'ascending',
	customGroups: {},
	collapsed: []
};
export const entriesView = persistentAtom<typeof ENTRIES_VIEW>('budget:entries-view', ENTRIES_VIEW, {
	encode: JSON.stringify,
	decode: (text) => ({ ...ENTRIES_VIEW, ...JSON.parse(text) })
});

export const arrangeTable = (fields: Partial<Arrangement>) => entriesView.set({ ...entriesView.get(), ...fields });

/** Moves group `key` to `index` within `keys`, the groups as shown, and keeps that order for this grouping. */
export function moveGroup(keys: readonly string[], key: string, index: number) {
	const order = keys.filter((other) => other !== key);
	order.splice(Math.max(0, Math.min(index, order.length)), 0, key);
	const view = entriesView.get();
	entriesView.set({ ...view, groupOrder: 'custom', customGroups: { ...view.customGroups, [view.group]: order } });
}

export function toggleGroup(id: string) {
	const { collapsed, ...rest } = entriesView.get();
	entriesView.set({ ...rest, collapsed: collapsed.includes(id) ? collapsed.filter((other) => other !== id) : [...collapsed, id] });
}

/** Members the overview leaves out, by id. Everyone else counts, members added later included. */
export const overviewHidden = persistentAtom<string[]>('budget:overview-hidden', [], { encode: JSON.stringify, decode: JSON.parse });

export function toggleOverviewMember(id: string) {
	const hidden = overviewHidden.get();
	overviewHidden.set(hidden.includes(id) ? hidden.filter((other) => other !== id) : [...hidden, id]);
}

/** How the overview is laid out, remembered between visits. */
export const viewSettings = persistentAtom<ViewSettings>(
	'budget:view',
	{ mode: 'average', periods: ['month', 'year'], share: true },
	{ encode: JSON.stringify, decode: JSON.parse }
);
