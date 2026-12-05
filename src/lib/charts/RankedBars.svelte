<!-- Ranked horizontal bars, one series: names on the left, value at each bar's tip. -->
<script lang="ts">
	import { formatMoney } from '../budget';
	import { rightRoundedBar } from './scale';

	let { rows, label }: { rows: { name: string; amount: number }[]; label: string } = $props();

	let width = $state(0);

	const ROW = 28;
	const BAR = 14;
	const NAME_WIDTH = 120;
	const VALUE_ROOM = 84;

	const max = $derived(Math.max(...rows.map((row) => row.amount), 0));
	const scale = $derived((amount: number) => (max ? (amount / max) * (width - NAME_WIDTH - VALUE_ROOM) : 0));
</script>

<div bind:clientWidth={width}>
	{#if width}
		<svg
			{width}
			height={rows.length * ROW}
			role="img"
			aria-label="{label}: {rows.map((row) => `${row.name} ${formatMoney(row.amount)}`).join(', ')}"
			class="tabular block text-xs"
		>
			{#each rows as row, index (row.name)}
				{@const top = index * ROW}
				<text x={NAME_WIDTH - 10} y={top + ROW / 2} dy="0.32em" text-anchor="end" fill="var(--color-ink)">
					{row.name.length > 18 ? `${row.name.slice(0, 17)}…` : row.name}
					<title>{row.name}</title>
				</text>
				<path d={rightRoundedBar(NAME_WIDTH, top + (ROW - BAR) / 2, Math.max(2, scale(row.amount)), BAR)} fill="var(--color-series-1)" />
				<text x={NAME_WIDTH + scale(row.amount) + 8} y={top + ROW / 2} dy="0.32em" fill="var(--color-muted)">
					{formatMoney(row.amount)}
				</text>
			{/each}
		</svg>
	{/if}
</div>
