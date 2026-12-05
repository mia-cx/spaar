<!--
	Switches between today's budget and the projected one. While projected, it counts the
	projection's changes and offers to make them current or to discard them.
-->
<script lang="ts">
	import { adoptProjection, discardProjection, type Environment, environment, projection } from './budget';

	const OPTIONS: Record<Environment, string> = { current: 'Current', projected: 'Projected' };
	const changes = $derived(Object.keys($projection.changed).length + $projection.removed.length);

	function adopt() {
		if (confirm(`Make the projection your current budget? Its ${changes} ${changes === 1 ? 'change replaces' : 'changes replace'} today's entries.`))
			adoptProjection();
	}

	function discard() {
		if (confirm(`Discard the projection? Its ${changes} ${changes === 1 ? 'change is' : 'changes are'} lost.`)) discardProjection();
	}

	const quiet =
		'rounded-md px-2 py-1.5 text-muted hover:bg-field hover:text-ink focus-visible:ring-2 focus-visible:ring-accent focus-visible:outline-none';
</script>

<div class="flex flex-wrap items-center gap-1 text-sm">
	<div role="radiogroup" aria-label="Budget" class="flex gap-1 rounded-lg bg-field p-1">
		{#each Object.entries(OPTIONS) as [value, label] (value)}
			<button
				type="button"
				role="radio"
				aria-checked={$environment === value}
				class="rounded-md px-3 py-1.5 text-muted hover:text-ink focus-visible:ring-2 focus-visible:ring-accent focus-visible:outline-none aria-checked:bg-surface aria-checked:text-ink aria-checked:shadow-sm {value ===
					'projected' && $environment === value
					? 'aria-checked:text-accent'
					: ''}"
				onclick={() => environment.set(value as Environment)}
			>
				{label}
			</button>
		{/each}
	</div>
	{#if $environment === 'projected'}
		<span class="px-1 text-muted">{changes === 0 ? 'Same as current' : `${changes} ${changes === 1 ? 'change' : 'changes'}`}</span>
		{#if changes}
			<button type="button" class={quiet} onclick={adopt}>Make current</button>
			<button type="button" class={quiet} onclick={discard}>Discard</button>
		{/if}
	{/if}
</div>
