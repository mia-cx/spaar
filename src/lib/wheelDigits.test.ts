import { describe, expect, it } from 'vitest';
import { placeAt, stepNumber } from './wheelDigits';

describe('scrolling digits', () => {
	// Proves: the pointer's character maps to the place value a person means to change.
	it.each([
		{ text: '-1250.5', index: 2, place: 100, why: 'hundreds digit' },
		{ text: '-1250.5', index: 6, place: 0.1, why: 'first decimal' },
		{ text: '-1250.5', index: 5, place: 1, why: 'decimal point counts as units' },
		{ text: '-1250.5', index: 0, place: 10_000, why: 'minus sign: next place up' },
		{ text: '950', index: -2, place: 1_000, why: 'left of the number grows it' },
		{ text: '3.75', index: 9, place: 0.01, why: 'right of the text: smallest place' },
		{ text: '', index: 0, place: 1, why: 'empty input steps units' }
	])('$why', ({ text, index, place }) => {
		expect(placeAt(text, index)).toBe(place);
	});

	// Proves: stepping keeps the shown precision, avoids float noise and respects a minimum.
	it.each([
		{ text: '-1250', place: 100, steps: 1, min: undefined, result: '-1150', why: 'up adds' },
		{ text: '0.1', place: 0.1, steps: 2, min: undefined, result: '0.3', why: 'no 0.30000000000000004' },
		{ text: '12', place: 0.01, steps: -1, min: undefined, result: '11.99', why: 'gains decimals when needed' },
		{ text: '1', place: 1, steps: -3, min: 1, result: '1', why: 'repeat count stays at least 1' }
	])('$why', ({ text, place, steps, min, result }) => {
		expect(stepNumber(text, place, steps, min)).toBe(result);
	});
});
