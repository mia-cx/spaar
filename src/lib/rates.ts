/**
 * Exchange rates from the European Central Bank's daily reference rates, via
 * Frankfurter (api.frankfurter.dev: free, no key, CORS open). Rates are kept
 * in this browser for a day, so the app works offline with the last ones it
 * saw. Only currency codes are sent; no amounts leave the device.
 */
import { persistentAtom } from '@nanostores/persistent';
import { atom, computed } from 'nanostores';

const API = 'https://api.frankfurter.dev/v1';
export const BASE = 'EUR';

/** How a foreign amount converts: at the latest rate, or averaged to smooth out swings. */
export const RATE_MODES = {
	latest: 'Latest rate',
	month: '30-day average',
	year: '1-year average'
} as const;
export type RateMode = keyof typeof RATE_MODES;

const DAY = 86_400_000;
const json = { encode: JSON.stringify, decode: JSON.parse };

/** Currency names by ISO code, as the rate source supports them. */
export const currencies = persistentAtom<Record<string, string>>('budget:fx-currencies', { [BASE]: 'Euro' }, json);

/** A year of daily rates per currency: units of that currency per euro. */
export const history = persistentAtom<{ fetchedOn: string; rates: Record<string, { date: string; rate: number }[]> }>(
	'budget:fx-history',
	{ fetchedOn: '', rates: {} },
	json
);

/** Set when the last attempt to load rates failed, so the app can say why amounts are missing. */
export const ratesError = atom<string | undefined>(undefined);

const isoDay = (at: number) => new Date(at).toISOString().slice(0, 10);

/**
 * Loads a year of rates for `codes` unless today's are already here. Safe to
 * call on every change: it fetches only what is missing or stale.
 */
export async function ensureRates(codes: Iterable<string>) {
	const wanted = [...new Set(codes)].filter((code) => code !== BASE).sort();
	const today = isoDay(Date.now());
	const { fetchedOn, rates } = history.get();
	const missing = fetchedOn === today ? wanted.filter((code) => !rates[code]) : wanted;
	try {
		if (Object.keys(currencies.get()).length <= 1) currencies.set(await (await fetch(`${API}/currencies`)).json());
		if (!missing.length) return;
		const from = isoDay(Date.now() - 366 * DAY);
		const response = await fetch(`${API}/${from}..?base=${BASE}&symbols=${missing.join(',')}`);
		if (!response.ok) throw new Error(`Rates request failed with ${response.status}`);
		const series: { rates: Record<string, Record<string, number>> } = await response.json();
		const loaded: Record<string, { date: string; rate: number }[]> = {};
		for (const [date, byCode] of Object.entries(series.rates)) {
			for (const [code, rate] of Object.entries(byCode)) (loaded[code] ??= []).push({ date, rate });
		}
		history.set({ fetchedOn: today, rates: { ...(fetchedOn === today ? rates : {}), ...loaded } });
		ratesError.set(undefined);
	} catch (error) {
		ratesError.set(error instanceof Error ? error.message : String(error));
	}
}

/** Units of `code` per euro under `mode`, or undefined while no rates are known for it. */
export function rateOf(code: string, mode: RateMode, rates = history.get().rates): number | undefined {
	if (code === BASE) return 1;
	const days = rates[code];
	if (!days?.length) return undefined;
	const window = mode === 'latest' ? days.slice(-1) : mode === 'month' ? days.filter(({ date }) => date >= isoDay(Date.now() - 30 * DAY)) : days;
	const used = window.length ? window : days.slice(-1);
	return used.reduce((sum, { rate }) => sum + rate, 0) / used.length;
}

/** Converts `amount` in `from` to `to`, or undefined while a rate is missing. */
export function convert(amount: number, from: string, to: string, mode: RateMode, rates = history.get().rates): number | undefined {
	const fromRate = rateOf(from, mode, rates);
	const toRate = rateOf(to, mode, rates);
	return fromRate === undefined || toRate === undefined ? undefined : (amount / fromRate) * toRate;
}

/** The loaded rates as a store, for views that redraw when new rates arrive. */
export const loadedRates = computed(history, ({ rates }) => rates);
