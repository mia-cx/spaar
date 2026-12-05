<!-- A year of one exchange rate as a sparkline, with its latest value and averages. -->
<script lang="ts">
	import { formatDay } from '../calendar';
	import Tooltip from './Tooltip.svelte';
	import { clampTip, linear } from './scale';

	let {
		from,
		to,
		points
	}: {
		from: string;
		to: string;
		/** Units of `to` per unit of `from`, oldest first. */
		points: { at: number; value: number }[];
	} = $props();

	let width = $state(0);
	let hovered = $state<number>();

	const HEIGHT = 56;
	const PAD = 6;
	const DAY = 86_400_000;

	const digits = $derived(points.at(-1)!.value < 10 ? 4 : 2);
	const format = (value: number) => value.toLocaleString(undefined, { minimumFractionDigits: digits, maximumFractionDigits: digits });
	const average = (days: number) => {
		const since = points.at(-1)!.at - days * DAY;
		const window = points.filter((point) => point.at >= since);
		return window.reduce((sum, point) => sum + point.value, 0) / window.length;
	};
	const change = $derived(points.at(-1)!.value / points[0].value - 1);

	const min = $derived(Math.min(...points.map((point) => point.value)));
	const max = $derived(Math.max(...points.map((point) => point.value)));
	const x = $derived(linear([0, points.length - 1], [PAD, width - PAD]));
	const y = $derived(linear([min, max], [HEIGHT - PAD, PAD]));
	const path = $derived(points.map((point, index) => `${index ? 'L' : 'M'}${x(index)},${y(point.value)}`).join(''));

	function onpointermove(event: PointerEvent) {
		const bounds = (event.currentTarget as SVGElement).getBoundingClientRect();
		const index = Math.round(((event.clientX - bounds.left - PAD) / (width - 2 * PAD)) * (points.length - 1));
		hovered = Math.max(0, Math.min(points.length - 1, index));
	}
</script>

<figure class="flex flex-col gap-2">
	<figcaption class="flex items-baseline justify-between gap-3">
		<span class="font-medium">1 {from} = {format(points.at(-1)!.value)} {to}</span>
		<span class="text-xs text-muted">{change >= 0 ? '+' : ''}{(change * 100).toFixed(1)}% in a year</span>
	</figcaption>
	<div class="relative" bind:clientWidth={width}>
		{#if width}
			<svg
				{width}
				height={HEIGHT}
				role="img"
				aria-label="{from} in {to} over the last year: from {format(points[0].value)} to {format(points.at(-1)!.value)}"
				class="block touch-none overflow-visible"
				{onpointermove}
				onpointerleave={() => (hovered = undefined)}
			>
				<path d={path} fill="none" stroke="var(--color-series-1)" stroke-width="2" stroke-linejoin="round" stroke-linecap="round" />
				<circle
					cx={x(hovered ?? points.length - 1)}
					cy={y(points[hovered ?? points.length - 1].value)}
					r="4"
					fill="var(--color-series-1)"
					stroke="var(--color-surface)"
					stroke-width="2"
				/>
			</svg>
		{/if}
		{#if hovered !== undefined}
			<Tooltip x={clampTip(x(hovered), width)} y={y(points[hovered].value)}>
				<p class="font-medium">{formatDay(points[hovered].at)}</p>
				<p class="text-muted">{format(points[hovered].value)} {to}</p>
			</Tooltip>
		{/if}
	</div>
	<dl class="tabular grid grid-cols-2 gap-x-3 text-xs text-muted">
		<dt>30-day average</dt>
		<dd class="text-right text-ink">{format(average(30))}</dd>
		<dt>1-year average</dt>
		<dd class="text-right text-ink">{format(average(366))}</dd>
	</dl>
</figure>
