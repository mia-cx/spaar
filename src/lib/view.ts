import { persistentAtom } from '@nanostores/persistent';
import type { Period } from './budget';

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

/** How the overview is laid out, remembered between visits. */
export const viewSettings = persistentAtom<ViewSettings>(
	'budget:view',
	{ mode: 'average', periods: ['month', 'year'], share: true },
	{ encode: JSON.stringify, decode: JSON.parse }
);
