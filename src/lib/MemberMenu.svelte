<!-- Switches who is using the app, renames them, and adds household members. -->
<script lang="ts">
	import { tick } from 'svelte';
	import { addMember, me, members, myEntries, removeMember, renameMember } from './household';

	let nameInput = $state<HTMLInputElement>();

	const current = $derived($members.find((member) => member.id === $me));

	async function add() {
		me.set(addMember(`Person ${$members.length + 1}`).id);
		await tick();
		nameInput?.select();
	}
</script>

<button
	type="button"
	popovertarget="household"
	style="anchor-name: --household"
	class="flex items-center gap-2 rounded-lg bg-field px-3 py-2 text-sm font-medium hover:text-ink focus-visible:ring-2 focus-visible:ring-accent focus-visible:outline-none"
>
	<span class="grid size-5 place-items-center rounded-full bg-ink text-[10px] text-page" aria-hidden="true">
		{current?.name.trim().slice(0, 1).toUpperCase() || '?'}
	</span>
	{current?.name || 'Unnamed'}
	<svg viewBox="0 0 16 16" class="size-3.5 text-muted" aria-hidden="true">
		<path d="M4 6l4 4 4-4" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round" />
	</svg>
</button>

<div
	id="household"
	popover
	style="position-anchor: --household; inset: auto; top: anchor(bottom); right: anchor(right)"
	class="mt-2 w-64 rounded-xl border border-line bg-surface p-2 text-sm text-ink shadow-xl"
>
	<fieldset class="flex flex-col">
		<legend class="px-2 pt-1 pb-2 text-xs text-muted">Using the app as</legend>
		{#each $members as member (member.id)}
			<label class="flex cursor-pointer items-center gap-2 rounded-md px-2 py-1.5 hover:bg-field has-focus-visible:ring-2 has-focus-visible:ring-accent">
				<input type="radio" name="member" class="accent-accent" checked={member.id === $me} onchange={() => me.set(member.id)} />
				<span class="truncate">{member.name || 'Unnamed'}</span>
			</label>
		{/each}
	</fieldset>

	<div class="mt-2 flex flex-col gap-2 border-t border-line px-2 pt-3 pb-1">
		<label class="flex flex-col gap-1 text-xs text-muted">
			Name
			<input
				bind:this={nameInput}
				class="rounded-md bg-field px-2 py-1.5 text-sm text-ink outline-none focus-visible:ring-2 focus-visible:ring-accent"
				value={current?.name ?? ''}
				oninput={(e) => renameMember($me, e.currentTarget.value)}
			/>
		</label>
		<div class="flex gap-2">
			<button
				type="button"
				class="rounded-md bg-ink px-3 py-1.5 font-medium text-page hover:opacity-90 focus-visible:ring-2 focus-visible:ring-accent focus-visible:ring-offset-2 focus-visible:ring-offset-surface focus-visible:outline-none"
				onclick={add}
			>
				Add person
			</button>
			{#if $members.length > 1 && !$myEntries.length}
				<button
					type="button"
					class="rounded-md px-3 py-1.5 text-muted hover:bg-field hover:text-ink focus-visible:ring-2 focus-visible:ring-accent focus-visible:outline-none"
					onclick={() => removeMember($me)}
				>
					Remove {current?.name || 'person'}
				</button>
			{/if}
		</div>
	</div>
</div>
