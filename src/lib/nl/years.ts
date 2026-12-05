import type { Step } from './tax';

export interface TaxYear {
	/** Box 1 rates (tax plus national insurance) below state pension age. */
	brackets: Step[];
	/** Algemene heffingskorting: `max`, then the steps (negative rates) phase it out. */
	generalCredit: { max: number; steps: Step[] };
	/** Arbeidskorting as steps over employment income. */
	labourCredit: Step[];
}

export const TAX_YEARS: Record<number, TaxYear> = {};
