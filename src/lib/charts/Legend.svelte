<script lang="ts">
	let { items }: { items: { name: string; color: string; line?: boolean }[] } = $props();
</script>

<ul class="flex flex-wrap gap-x-4 gap-y-1 text-xs text-muted">
	{#each items as { name, color, line } (name)}
		<li class="flex items-center gap-1.5">
			<span class={line ? 'h-0.5 w-3 rounded-full' : 'size-2.5 rounded-sm'} style:background={color}></span>
			{name}
		</li>
	{/each}
</ul>
