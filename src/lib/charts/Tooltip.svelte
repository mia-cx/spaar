<script lang="ts">
	import type { Snippet } from 'svelte';

	let { x, y, children }: { x: number; y: number; children: Snippet } = $props();
</script>

<div
	role="tooltip"
	class="tabular pointer-events-none absolute z-10 min-w-36 -translate-x-1/2 -translate-y-full rounded-lg border border-line bg-surface px-3 py-2 text-xs shadow-lg"
	style:left="{x}px"
	style:top="{y - 10}px"
>
	{@render children()}
</div>
