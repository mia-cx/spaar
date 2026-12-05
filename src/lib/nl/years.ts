/**
 * Dutch box 1 parameters per year. Sources and status per number:
 * docs/research/nl-tax-and-toeslagen.md (section 2).
 * 2026 is official; 2027 is the Belastingdienst's expected set, pending the
 * Eerste Kamer vote on Belastingplan 2027.
 */
import type { Step } from './tax';

export interface TaxYear {
	/** Box 1 rates (tax plus national insurance) below state pension age. */
	brackets: Step[];
	/** Algemene heffingskorting: `max`, then the steps (negative rates) phase it out. */
	generalCredit: { max: number; steps: Step[] };
	/** Arbeidskorting as steps over employment income. */
	labourCredit: Step[];
}

export const TAX_YEARS: Record<number, TaxYear> = {
	2026: {
		brackets: [
			{ from: 0, rate: 0.3575 },
			{ from: 38_883, rate: 0.3756 },
			{ from: 78_426, rate: 0.495 }
		],
		generalCredit: { max: 3_115, steps: [{ from: 29_736, rate: -0.06398 }] },
		labourCredit: [
			{ from: 0, rate: 0.08324 },
			{ from: 11_965, rate: 0.31009 },
			{ from: 25_845, rate: 0.0195 },
			{ from: 45_592, rate: -0.0651 },
			{ from: 132_920, rate: 0 }
		]
	},
	2027: {
		brackets: [
			{ from: 0, rate: 0.3584 },
			{ from: 39_337, rate: 0.3802 },
			{ from: 80_819, rate: 0.495 }
		],
		generalCredit: { max: 3_164, steps: [{ from: 30_910, rate: -0.0634 }] },
		labourCredit: [
			{ from: 0, rate: 0.08273 },
			{ from: 12_438, rate: 0.30297 },
			{ from: 26_865, rate: 0.01869 },
			{ from: 47_784, rate: -0.0651 },
			{ from: 136_740, rate: 0 }
		]
	}
};
