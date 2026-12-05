<!--
	Switches between today's budget and the projected one. While projected, it counts the selected
	person's projected changes and offers to make them current or to discard them; other people's
	projections stay as they are.
-->
<script lang="ts">
	import {
		adoptProjection,
		currentEntries,
		discardProjection,
		type Environment,
		environment,
		projectedChanges,
		projection
	} from './budget';
	import { me, memberNames } from './household';

	const OPTIONS: Record<Environment, string> = { current: 'Current', projected: 'Projected' };
	const changes = $derived(projectedChanges($projection, $currentEntries, $me));
	const name = $derived($memberNames.get($me) || 'this person');
	const counted = (verb: string) => `${changes} ${changes === 1 ? 'change' : 'changes'} ${verb}`;

	function adopt() {
		if (confirm(`Make ${name}'s projection current? ${counted('to')} ${name}'s entries replace today's. Other people's projections stay.`))
			adoptProjection($me);
	}

	function discard() {
		if (confirm(`Discard ${name}'s projection? ${counted('to')} ${name}'s entries are lost. Other people's projections stay.`))
			discardProjection($me);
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
		<span class="px-1 text-muted">{changes === 0 ? `${name}: same as current` : `${name}: ${changes} ${changes === 1 ? 'change' : 'changes'}`}</span>
		{#if changes}
			<button type="button" class={quiet} onclick={adopt}>Make current</button>
			<button type="button" class={quiet} onclick={discard}>Discard</button>
		{/if}
	{/if}
</div>
