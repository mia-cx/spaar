<!-- Spending per week (Monday to Sunday) across a calendar year, one column per week. -->
<script lang="ts">
	import { formatCompact, formatMoney } from '../budget';
	import { formatDay, MONTH_NAMES, type YearView } from '../calendar';
	import Tooltip from './Tooltip.svelte';
	import { clampTip, linear, niceTicks, topRoundedBar } from './scale';

	let { view }: { view: YearView } = $props();

	let width = $state(0);
	let hovered = $state<number>();

	const HEIGHT = 180;
	const M = { top: 20, right: 8, bottom: 24, left: 56 };
	const GAP = 2;
	const DAY = 86_400_000;

	const weeks = $derived(view.weeks);
	const ticks = $derived(niceTicks(0, Math.max(...weeks.map((week) => week.out))));
	const y = $derived(linear([0, ticks.at(-1)!], [HEIGHT - M.bottom, M.top]));
	const band = $derived((width - M.left - M.right) / weeks.length);
	const barWidth = $derived(Math.max(1, Math.min(24, band - GAP)));
	const centre = (index: number) => M.left + band * (index + 0.5);
	const heaviest = $derived(weeks.reduce((max, week, index) => (week.out > weeks[max].out ? index : max), 0));

	/** The week holding the 1st of each month carries that month's axis label. */
	const monthStarts = $derived(
		MONTH_NAMES.map((name, month) => {
			const first = Date.UTC(view.year, month, 1);
			return { name, index: weeks.findIndex((week) => first >= week.start && first < week.start + 7 * DAY) };
		})
	);
</script>

<div class="relative" bind:clientWidth={width}>
	{#if width}
		<svg
			{width}
			height={HEIGHT}
			role="img"
			aria-label="Spending per week in {view.year}, heaviest the week of {formatDay(weeks[heaviest].start)} at {formatMoney(weeks[heaviest].out)}"
			class="tabular block overflow-visible text-[11px]"
		>
			{#each ticks as tick (tick)}
				<line x1={M.left} x2={width - M.right} y1={y(tick)} y2={y(tick)} stroke={tick ? 'var(--color-grid)' : 'var(--color-axis)'} />
				<text x={M.left - 8} y={y(tick)} dy="0.32em" text-anchor="end" fill="var(--color-muted)">{formatCompact(tick)}</text>
			{/each}

			{#each weeks as week, index (week.start)}
				{#if week.out}
					<path
						d={topRoundedBar(centre(index) - barWidth / 2, y(week.out), barWidth, HEIGHT - M.bottom - y(week.out), barWidth < 8 ? 1 : 4)}
						fill="var(--color-series-1)"
						opacity={hovered === undefined || hovered === index ? 1 : 0.45}
					/>
				{/if}
				<rect
					role="presentation"
					x={M.left + band * index}
					y={M.top}
					width={band}
					height={HEIGHT - M.top - M.bottom}
					fill="transparent"
					onpointerenter={() => (hovered = index)}
					onpointerleave={() => (hovered = undefined)}
				/>
			{/each}

			{#each monthStarts as { name, index }, month (name)}
				{#if index >= 0 && (band * 4.3 >= 32 || month % 3 === 0)}
					<text x={centre(index)} y={HEIGHT - 6} text-anchor="middle" fill="var(--color-muted)">{name}</text>
				{/if}
			{/each}

			{#if weeks[heaviest].out}
				<text x={clampTip(centre(heaviest), width, 24)} y={y(weeks[heaviest].out) - 6} text-anchor="middle" fill="var(--color-ink)" font-weight="600">
					{formatCompact(weeks[heaviest].out)}
				</text>
			{/if}
		</svg>
	{/if}

	{#if hovered !== undefined}
		{@const week = weeks[hovered]}
		<Tooltip x={clampTip(centre(hovered), width)} y={y(week.out)}>
			<p class="mb-1 font-medium">Week of {formatDay(week.start)}</p>
			<p class="flex justify-between gap-4"><span>Out</span>{formatMoney(week.out)}</p>
			<p class="flex justify-between gap-4"><span>In</span>{formatMoney(week.in)}</p>
		</Tooltip>
	{/if}
</div>
