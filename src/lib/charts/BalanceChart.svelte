<!-- Running balance day by day from 1 January: where lumpy bills make the year dip. -->
<script lang="ts">
	import { formatCompact, formatMoney, formatSigned } from '../budget';
	import { formatDay, MONTH_NAMES, type YearView } from '../calendar';
	import Tooltip from './Tooltip.svelte';
	import { clampTip, linear, niceTicks } from './scale';

	let { view }: { view: YearView } = $props();

	let width = $state(0);
	let hovered = $state<number>();

	const HEIGHT = 220;
	const M = { top: 24, right: 12, bottom: 24, left: 56 };

	const points = $derived(view.balance);
	const ticks = $derived(niceTicks(Math.min(...points.map((p) => p.value)), Math.max(...points.map((p) => p.value))));
	const y = $derived(linear([ticks[0], ticks.at(-1)!], [HEIGHT - M.bottom, M.top]));
	const x = $derived(linear([0, points.length - 1], [M.left, width - M.right]));
	const line = $derived(points.map((point, day) => `${day ? 'L' : 'M'}${x(day)},${y(point.value)}`).join(''));
	const area = $derived(`${line}L${x(points.length - 1)},${y(0)}L${x(0)},${y(0)}Z`);
	const lowest = $derived(points.reduce((min, point, day) => (point.value < points[min].value ? day : min), 0));
	const end = $derived(points.length - 1);

	function onpointermove(event: PointerEvent) {
		const bounds = (event.currentTarget as SVGElement).getBoundingClientRect();
		const day = Math.round(((event.clientX - bounds.left - M.left) / (width - M.left - M.right)) * end);
		hovered = Math.max(0, Math.min(end, day));
	}
</script>

<div class="relative" bind:clientWidth={width}>
	{#if width}
		<svg
			{width}
			height={HEIGHT}
			role="img"
			aria-label="Running balance through {view.year}: lowest {formatMoney(points[lowest].value)} on {formatDay(points[lowest].at)}, ending at {formatMoney(points[end].value)}"
			class="tabular block touch-none overflow-visible text-[11px]"
			{onpointermove}
			onpointerleave={() => (hovered = undefined)}
		>
			{#each ticks as tick (tick)}
				<line x1={M.left} x2={width - M.right} y1={y(tick)} y2={y(tick)} stroke={tick ? 'var(--color-grid)' : 'var(--color-axis)'} />
				<text x={M.left - 8} y={y(tick)} dy="0.32em" text-anchor="end" fill="var(--color-muted)">{formatCompact(tick)}</text>
			{/each}
			{#each MONTH_NAMES as name, month (name)}
				{@const day = Math.round((Date.UTC(view.year, month, 1) - points[0].at) / 86_400_000)}
				{#if width > 480 || month % 3 === 0}
					<text x={x(day)} y={HEIGHT - 6} fill="var(--color-muted)">{name}</text>
				{/if}
			{/each}

			<path d={area} fill="var(--color-series-1)" fill-opacity="0.1" />
			<path d={line} fill="none" stroke="var(--color-series-1)" stroke-width="2" stroke-linejoin="round" stroke-linecap="round" />

			{#if points[lowest].value < 0}
				<circle cx={x(lowest)} cy={y(points[lowest].value)} r="4" fill="var(--color-series-1)" stroke="var(--color-surface)" stroke-width="2" />
				<text
					x={x(lowest)}
					y={y(points[lowest].value) + 18}
					text-anchor={lowest > end / 2 ? 'end' : 'start'}
					fill="var(--color-ink)"
					font-weight="600"
				>
					Lowest {formatCompact(points[lowest].value)}
				</text>
			{/if}
			<circle cx={x(end)} cy={y(points[end].value)} r="4" fill="var(--color-series-1)" stroke="var(--color-surface)" stroke-width="2" />
			<text x={x(end) - 8} y={y(points[end].value) - 10} text-anchor="end" fill="var(--color-ink)" font-weight="600">
				{formatCompact(points[end].value)}
			</text>

			{#if hovered !== undefined}
				<line x1={x(hovered)} x2={x(hovered)} y1={M.top} y2={HEIGHT - M.bottom} stroke="var(--color-axis)" />
				<circle cx={x(hovered)} cy={y(points[hovered].value)} r="4" fill="var(--color-series-1)" stroke="var(--color-surface)" stroke-width="2" />
			{/if}
		</svg>
	{/if}

	{#if hovered !== undefined}
		{@const point = points[hovered]}
		{@const net = point.value - (points[hovered - 1]?.value ?? 0)}
		<Tooltip x={clampTip(x(hovered), width)} y={y(point.value)}>
			<p class="mb-1 font-medium">{formatDay(point.at)}</p>
			<p class="flex justify-between gap-4"><span>Balance</span>{formatMoney(point.value)}</p>
			{#if net}<p class="flex justify-between gap-4 text-muted"><span>That day</span>{formatSigned(net)}</p>{/if}
		</Tooltip>
	{/if}
</div>
