<!-- Spending per calendar month, stacked by category, with each month's income as a tick on the same axis. -->
<script lang="ts">
	import { formatCompact, formatMoney } from '../budget';
	import { MONTH_NAMES, type YearView } from '../calendar';
	import type { Series } from './colors';
	import Legend from './Legend.svelte';
	import Tooltip from './Tooltip.svelte';
	import { clampTip, linear, niceTicks, topRoundedBar } from './scale';

	let { view, series }: { view: YearView; series: Series } = $props();

	let width = $state(0);
	let hovered = $state<number>();

	const HEIGHT = 240;
	const M = { top: 20, right: 8, bottom: 28, left: 56 };
	const GAP = 2;

	const months = $derived(
		view.months.map((month, index) => {
			const bySeries = new Map<string, number>();
			for (const [category, amount] of month.byCategory) {
				const name = series.series(category);
				bySeries.set(name, (bySeries.get(name) ?? 0) + amount);
			}
			const stack = series.legend.filter((name) => bySeries.has(name)).map((name) => ({ name, amount: bySeries.get(name)! }));
			return { index, in: month.in, out: month.out, stack };
		})
	);

	const ticks = $derived(niceTicks(0, Math.max(...months.flatMap((month) => [month.in, month.out]))));
	const y = $derived(linear([0, ticks.at(-1)!], [HEIGHT - M.bottom, M.top]));
	const band = $derived((width - M.left - M.right) / 12);
	const barWidth = $derived(Math.min(24, band * 0.55));
	const centre = (index: number) => M.left + band * (index + 0.5);
	const heaviest = $derived(months.reduce((max, month) => (month.out > max.out ? month : max), months[0]));

	/** Stack segments bottom-up; each above the first gives up 2px at its base as the surface gap. */
	function segments(month: (typeof months)[number]) {
		let base = HEIGHT - M.bottom;
		return month.stack.map((part, index) => {
			const height = HEIGHT - M.bottom - y(part.amount);
			const top = base - height;
			base = top;
			return { ...part, top, height: Math.max(0, height - (index ? GAP : 0)) };
		});
	}
</script>

<figure class="flex flex-col gap-3">
	<div class="relative" bind:clientWidth={width}>
		{#if width}
			<svg
				{width}
				height={HEIGHT}
				role="img"
				aria-label="Spending per month in {view.year}, heaviest in {MONTH_NAMES[heaviest.index]} at {formatMoney(heaviest.out)}"
				class="tabular block overflow-visible text-[11px]"
			>
				{#each ticks as tick (tick)}
					<line x1={M.left} x2={width - M.right} y1={y(tick)} y2={y(tick)} stroke={tick ? 'var(--color-grid)' : 'var(--color-axis)'} />
					<text x={M.left - 8} y={y(tick)} dy="0.32em" text-anchor="end" fill="var(--color-muted)">{formatCompact(tick)}</text>
				{/each}

				{#each months as month (month.index)}
					{@const x = centre(month.index) - barWidth / 2}
					<clipPath id="month-{month.index}">
						<path d={topRoundedBar(x, y(month.out), barWidth, HEIGHT - M.bottom - y(month.out))} />
					</clipPath>
					<g clip-path="url(#month-{month.index})" opacity={hovered === undefined || hovered === month.index ? 1 : 0.45}>
						{#each segments(month) as segment (segment.name)}
							<rect {x} y={segment.top} width={barWidth} height={segment.height} fill={series.color(segment.name)} />
						{/each}
					</g>
					{#if month.in}
						<line
							x1={x - 5}
							x2={x + barWidth + 5}
							y1={y(month.in)}
							y2={y(month.in)}
							stroke="var(--color-ink)"
							stroke-width="2"
							stroke-linecap="round"
						/>
					{/if}
					<text x={centre(month.index)} y={HEIGHT - 8} text-anchor="middle" fill="var(--color-muted)">
						{band < 30 ? MONTH_NAMES[month.index].slice(0, 1) : MONTH_NAMES[month.index]}
					</text>
					<rect
						role="presentation"
						x={M.left + band * month.index}
						y={M.top}
						width={band}
						height={HEIGHT - M.top - M.bottom}
						fill="transparent"
						onpointerenter={() => (hovered = month.index)}
						onpointerleave={() => (hovered = undefined)}
					/>
				{/each}

				{#if heaviest.out}
					<text x={centre(heaviest.index)} y={y(heaviest.out) - 6} text-anchor="middle" fill="var(--color-ink)" font-weight="600">
						{formatCompact(heaviest.out)}
					</text>
				{/if}
			</svg>
		{/if}

		{#if hovered !== undefined}
			{@const month = months[hovered]}
			<Tooltip x={clampTip(centre(hovered), width)} y={y(Math.max(month.out, month.in))}>
				<p class="mb-1 font-medium">{MONTH_NAMES[hovered]} {view.year}</p>
				{#each month.stack.toReversed() as part (part.name)}
					<p class="flex items-center justify-between gap-4">
						<span class="flex items-center gap-1.5"><span class="size-2 rounded-sm" style:background={series.color(part.name)}></span>{part.name}</span>
						{formatMoney(part.amount)}
					</p>
				{/each}
				<p class="mt-1 flex justify-between gap-4 border-t border-line pt-1"><span>Out</span>{formatMoney(month.out)}</p>
				<p class="flex justify-between gap-4"><span>In</span>{formatMoney(month.in)}</p>
			</Tooltip>
		{/if}
	</div>
	<figcaption>
		<Legend items={[...series.legend.map((name) => ({ name, color: series.color(name) })), { name: 'Income', color: 'var(--color-ink)', line: true }]} />
	</figcaption>
</figure>
