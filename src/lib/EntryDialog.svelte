<!-- Edits one entry from the overview. Changes save as you type; only the owner can change what others see. -->
<script lang="ts">
	import { entries, formatSigned, removeEntries, spread } from './budget';
	import * as fields from './EntryFields.svelte';
	import { me, memberNames, netById } from './household';

	let { id = $bindable() }: { id: string | undefined } = $props();

	let dialog = $state<HTMLDialogElement>();

	const entry = $derived($entries.find((candidate) => candidate.id === id));
	const isMine = $derived(entry?.owner === $me);

	$effect(() => {
		if (entry && !dialog?.open) dialog?.showModal();
		if (!entry && dialog?.open) dialog.close();
	});

	function remove() {
		if (entry) removeEntries(new Set([entry.id]));
		id = undefined;
	}

	const field =
		'w-full rounded-md bg-field px-2 py-1.5 text-sm text-ink outline-none focus-visible:ring-2 focus-visible:ring-accent disabled:opacity-60';
	const ROWS = [
		['To / from', fields.party],
		['Purpose', fields.purpose],
		['Amount', fields.amount],
		['Every', fields.frequency],
		['Date', fields.date],
		['Category', fields.category]
	] as const;
</script>

<dialog
	bind:this={dialog}
	aria-labelledby="entry-dialog-title"
	class="m-auto w-[min(28rem,calc(100vw-2rem))] rounded-xl border border-line bg-surface p-0 text-ink shadow-2xl backdrop:bg-black/30"
	onclose={() => (id = undefined)}
>
	{#if entry}
		<form method="dialog" class="flex flex-col gap-4 p-5">
			<h2 id="entry-dialog-title" class="font-semibold">
				{isMine ? 'Edit entry' : `Edit ${$memberNames.get(entry.owner) ?? 'shared'}’s entry`}
			</h2>
			<div class="grid grid-cols-[7rem_1fr] items-center gap-x-3 gap-y-2 text-sm">
				{#each ROWS as [label, input] (label)}
					<span class="text-muted">{label}</span>
					{@render input(entry, field)}
				{/each}
				{#if entry.amount > 0}
					<span class="text-muted">Tax</span>
					{@render fields.taxation(entry, field)}
					{#if entry.tax === 'wage' || entry.tax === 'benefit' || entry.tax === 'wajong'}
						<span class="text-muted">Before tax</span>
						{@render fields.beforeTax(entry, field)}
					{/if}
				{/if}
				<span class="text-muted">Others see</span>
				{@render fields.visibility(entry, field, !isMine)}
				<span class="text-muted">Per month</span>
				<span class="tabular px-2 font-medium">{formatSigned(spread($netById.get(entry.id) ?? entry))}</span>
			</div>
			<div class="flex justify-between gap-2 pt-2">
				<button
					type="button"
					class="rounded-md px-3 py-2 text-sm text-spend hover:bg-field focus-visible:ring-2 focus-visible:ring-accent focus-visible:outline-none"
					onclick={remove}
				>
					Delete entry
				</button>
				<button
					class="rounded-md bg-ink px-4 py-2 text-sm font-medium text-page hover:opacity-90 focus-visible:ring-2 focus-visible:ring-accent focus-visible:ring-offset-2 focus-visible:ring-offset-surface focus-visible:outline-none"
				>
					Done
				</button>
			</div>
		</form>
	{/if}
</dialog>
