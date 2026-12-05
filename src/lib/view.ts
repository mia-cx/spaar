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

/** How the overview is laid out, remembered between visits. */
export const viewSettings = persistentAtom<ViewSettings>(
	'budget:view',
	{ mode: 'average', periods: ['month', 'year'], share: true },
	{ encode: JSON.stringify, decode: JSON.parse }
);
