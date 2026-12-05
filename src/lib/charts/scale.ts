/** A round step near `span / count`: 1, 2, 2.5 or 5 times a power of ten. */
function niceStep(span: number, count: number) {
	const raw = span / count;
	const power = 10 ** Math.floor(Math.log10(raw));
	const step = [1, 2, 2.5, 5, 10].find((factor) => factor * power >= raw) ?? 10;
	return step * power;
}

/** Round axis ticks covering `min`..`max` (both include zero), roughly `count` of them. */
export function niceTicks(min: number, max: number, count = 4): number[] {
	const low = Math.min(0, min);
	const high = Math.max(0, max);
	if (high === low) return [0, 1];
	const step = niceStep(high - low, count);
	const ticks: number[] = [];
	for (let tick = Math.floor(low / step) * step; tick < high + step / 2; tick += step) ticks.push(tick);
	if (ticks.at(-1)! < high) ticks.push(ticks.at(-1)! + step);
	return ticks;
}

/** Maps `domain` linearly onto `range`. */
export const linear =
	([d0, d1]: [number, number], [r0, r1]: [number, number]) =>
	(value: number) =>
		d1 === d0 ? r0 : r0 + ((value - d0) / (d1 - d0)) * (r1 - r0);

/** SVG path for a bar with 4px-rounded top corners and a square base. */
export function topRoundedBar(x: number, y: number, width: number, height: number, radius = 4) {
	const r = Math.max(0, Math.min(radius, width / 2, height));
	return `M${x},${y + height}V${y + r}Q${x},${y} ${x + r},${y}H${x + width - r}Q${x + width},${y} ${x + width},${y + r}V${y + height}Z`;
}

/** SVG path for a bar growing right from `x`, with a rounded data-end. */
export function rightRoundedBar(x: number, y: number, width: number, height: number, radius = 4) {
	const r = Math.max(0, Math.min(radius, height / 2, width));
	return `M${x},${y}H${x + width - r}Q${x + width},${y} ${x + width},${y + r}V${y + height - r}Q${x + width},${y + height} ${x + width - r},${y + height}H${x}Z`;
}

/** Keeps a tooltip anchored at `x` inside a chart `width` wide. */
export const clampTip = (x: number, width: number, margin = 90) => Math.min(Math.max(x, margin), width - margin);
