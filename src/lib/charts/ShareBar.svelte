<!-- One whole split into parts: a tall segmented bar with shares printed inside the blocks that fit them. -->
<script lang="ts">
	import { formatMoney } from '../budget';
	import Legend from './Legend.svelte';
	import Tooltip from './Tooltip.svelte';
	import { clampTip } from './scale';

	interface Part {
		name: string;
		amount: number;
		color: string;
	}

	let { parts, label }: { parts: Part[]; label: string } = $props();

	let width = $state(0);
	let hovered = $state<number>();

	const GAP = 2;
	const LABEL_ROOM = 44;

	const total = $derived(parts.reduce((sum, part) => sum + part.amount, 0));
	const blocks = $derived.by(() => {
		const usable = width - GAP * Math.max(0, parts.length - 1);
		let x = 0;
		return parts.map((part) => {
			const w = total ? (part.amount / total) * usable : 0;
			const block = { ...part, x, w, share: total ? part.amount / total : 0 };
			x += w + GAP;
			return block;
		});
	});
	const percent = (share: number) => `${Math.round(share * 100)}%`;
	const darkText = (color: string) => color.endsWith('-4)');
</script>

<figure class="flex flex-col gap-3">
	<div class="relative h-7" bind:clientWidth={width}>
		<div
			role="img"
			aria-label="{label}: {parts.map((part) => `${part.name} ${percent(part.amount / total)}`).join(', ')}"
			class="relative h-full"
		>
			{#each blocks as block, index (block.name)}
				<div
					aria-hidden="true"
					class="absolute top-0 flex h-full items-center overflow-visible rounded px-2 text-xs font-medium {darkText(block.color)
						? 'text-[#0b0b0b]'
						: 'text-white'}"
					style:left="{block.x}px"
					style:width="{block.w}px"
					style:background={block.color}
					onpointerenter={() => (hovered = index)}
					onpointerleave={() => (hovered = undefined)}
				>
					{#if block.w >= LABEL_ROOM}{percent(block.share)}{/if}
				</div>
			{/each}
		</div>
		{#if hovered !== undefined}
			{@const block = blocks[hovered]}
			<Tooltip x={clampTip(block.x + block.w / 2, width)} y={0}>
				<p class="font-medium">{block.name}</p>
				<p class="text-muted">{formatMoney(block.amount)} · {percent(block.share)}</p>
			</Tooltip>
		{/if}
	</div>
	<figcaption><Legend items={parts} /></figcaption>
</figure>
