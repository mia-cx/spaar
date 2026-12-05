import type { Attachment } from 'svelte/attachments';

/**
 * The place value of the character at `index` in a number's text: 100 for the
 * hundreds digit, 0.01 for the second decimal. Left of the digits is the next
 * place up (so 950 can grow to 1950); right of the text is the smallest place;
 * the decimal point counts as units.
 */
export function placeAt(text: string, index: number): number {
	const dot = text.indexOf('.') === -1 ? text.length : text.indexOf('.');
	const decimals = Math.max(0, text.length - dot - 1);
	if (index >= text.length) return 10 ** -decimals;
	const firstDigit = text.search(/\d/);
	if (firstDigit === -1 || index < firstDigit) return 10 ** Math.max(0, dot - Math.max(firstDigit, 0));
	if (index === dot) return 1;
	return index < dot ? 10 ** (dot - index - 1) : 10 ** -(index - dot);
}

/** `text` plus `steps` × `place`, kept at no fewer decimals than before, and not below `min`. */
export function stepNumber(text: string, place: number, steps: number, min = Number.NEGATIVE_INFINITY): string {
	const dot = text.indexOf('.');
	const decimals = Math.max(dot === -1 ? 0 : text.length - dot - 1, place < 1 ? Math.round(-Math.log10(place)) : 0);
	return Math.max(min, Number(text || 0) + steps * place).toFixed(decimals);
}

/** Scroll distance in pixels that counts as one step on trackpads, which report many small deltas. */
const PIXELS_PER_STEP = 50;
/** Chromium and Safari report a mouse-wheel notch as a multiple of this in the legacy `wheelDeltaY`. */
const NOTCH = 120;

/** Steps one wheel event is worth: one per notch or line, or a share of PIXELS_PER_STEP for trackpads. */
function stepsOf(event: WheelEvent & { wheelDeltaY?: number }): number {
	const legacy = event.wheelDeltaY ?? 0;
	if (event.deltaMode !== WheelEvent.DOM_DELTA_PIXEL || (legacy !== 0 && legacy % NOTCH === 0)) return -Math.sign(event.deltaY);
	return -event.deltaY / PIXELS_PER_STEP;
}

let measure: CanvasRenderingContext2D | null | undefined;
const charWidth = (input: HTMLInputElement) => {
	measure ??= document.createElement('canvas').getContext('2d');
	if (!measure) return 0;
	measure.font = getComputedStyle(input).font;
	return measure.measureText('0').width;
};

/** Index of the character under `clientX` in a monospace input, from either alignment. */
function indexUnder(input: HTMLInputElement, clientX: number): number {
	const style = getComputedStyle(input);
	const rect = input.getBoundingClientRect();
	const width = charWidth(input);
	if (!width) return input.value.length;
	if (style.textAlign === 'right' || style.textAlign === 'end') {
		const right = rect.right - parseFloat(style.borderRightWidth) - parseFloat(style.paddingRight);
		return input.value.length - 1 - Math.floor((right - clientX) / width);
	}
	const left = rect.left + parseFloat(style.borderLeftWidth) + parseFloat(style.paddingLeft);
	return Math.floor((clientX - left) / width);
}

/**
 * Scrolling over a focused number input steps the digit under the pointer by
 * one per scroll tick: up adds, down subtracts. Saves through the input's
 * change event. Needs a monospace font to find the digit.
 */
export const wheelDigits: Attachment<HTMLInputElement> = (input) => {
	let pending = 0;
	const onWheel = (event: WheelEvent) => {
		if (document.activeElement !== input) return;
		event.preventDefault();
		pending += stepsOf(event);
		const steps = Math.trunc(pending);
		if (!steps) return;
		pending -= steps;
		const place = placeAt(input.value, indexUnder(input, event.clientX));
		const min = input.min === '' ? undefined : Number(input.min);
		input.value = stepNumber(input.value, place, steps, min);
		input.dispatchEvent(new Event('change', { bubbles: true }));
	};
	input.addEventListener('wheel', onWheel, { passive: false });
	return () => input.removeEventListener('wheel', onWheel);
};
