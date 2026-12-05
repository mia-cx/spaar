<script lang="ts">
	import { tick } from 'svelte';
	import { addEntries, type Entry, formatSigned, newEntry, removeEntries, spread } from '#lib/budget.js';
	import * as fields from '#lib/EntryFields.svelte';
	import ColumnResizer from '#lib/ColumnResizer.svelte';
	import { me, myEntries } from '#lib/household.js';
	import { columnWidths, setColumnWidth } from '#lib/view.js';

	async function addRow() {
		const entry = newEntry({ owner: $me });
		addEntries([entry]);
		await tick();
		document.querySelector<HTMLInputElement>(`[data-row="${entry.id}"] input`)?.focus();
	}

	/** Enter in the last row starts a new one, so a list can be typed without the mouse. */
	function onRowKeydown(event: KeyboardEvent, entry: Entry) {
		if (event.key !== 'Enter' || $myEntries.at(-1)?.id !== entry.id) return;
		(event.target as HTMLElement).dispatchEvent(new Event('change', { bubbles: true }));
		addRow();
	}

	const tone = (amount: number) => (amount > 0 ? 'text-income' : amount < 0 ? 'text-spend' : 'text-muted');

	const field =
		'w-full rounded-md bg-transparent px-2 py-1.5 outline-none hover:bg-field focus-visible:bg-field focus-visible:ring-2 focus-visible:ring-accent';
	/** Resizable columns, with their default widths in px. */
	const COLUMNS = [
		{ key: 'party', label: 'To / from', width: 180, input: fields.party },
		{ key: 'purpose', label: 'Purpose', width: 200, input: fields.purpose },
		{ key: 'amount', label: 'Amount', width: 120, input: fields.amount, end: true },
		{ key: 'every', label: 'Every', width: 170, input: fields.frequency },
		{ key: 'date', label: 'Date', width: 150, input: fields.date },
		{ key: 'category', label: 'Category', width: 150, input: fields.category },
		{ key: 'visibility', label: 'Others see', width: 210, input: fields.visibility },
		{ key: 'perMonth', label: 'Per month', width: 120, end: true }
	];
	const DELETE_WIDTH = 44;

	const widthOf = (column: (typeof COLUMNS)[number]) => $columnWidths[column.key] ?? column.width;
	const tableWidth = $derived(COLUMNS.reduce((sum, column) => sum + widthOf(column), DELETE_WIDTH));
</script>

<svelte:head>
	<title>Entries · Household budget</title>
</svelte:head>

<main class="flex flex-col gap-3">
	<h1 class="sr-only">Your entries</h1>
	<div class="w-fit max-w-full overflow-x-auto rounded-xl border border-line bg-surface">
		<table class="tabular table-fixed text-sm" style:width="{tableWidth}px">
			<colgroup>
				{#each COLUMNS as column (column.key)}
					<col style:width="{widthOf(column)}px" />
				{/each}
				<col style:width="{DELETE_WIDTH}px" />
			</colgroup>
			<thead class="text-left text-muted">
				<tr class="border-b border-line">
					{#each COLUMNS as column (column.key)}
						<th class="relative px-3 py-2 font-medium {column.end ? 'text-right' : ''}">
							<span class="block truncate">{column.label}</span>
							<ColumnResizer
								label={column.label}
								width={widthOf(column)}
								onresize={(width) => setColumnWidth(column.key, width)}
							/>
						</th>
					{/each}
					<th><span class="sr-only">Delete</span></th>
				</tr>
			</thead>
			<tbody>
				{#each $myEntries as entry (entry.id)}
					<tr data-row={entry.id} class="border-b border-line last:border-0" onkeydown={(e) => onRowKeydown(e, entry)}>
						{#each COLUMNS as { key, input } (key)}
							{#if input}<td class="px-1 py-1">{@render input(entry, field)}</td>{/if}
						{/each}
						<td class="truncate px-3 py-1 text-right {tone(entry.amount)}">{formatSigned(spread(entry))}</td>
						<td class="px-1 py-1">
							<button
								type="button"
								aria-label="Delete {entry.party || entry.purpose || 'this entry'}"
								class="grid size-8 place-items-center rounded-md text-muted hover:bg-field hover:text-ink focus-visible:ring-2 focus-visible:ring-accent focus-visible:outline-none"
								onclick={() => removeEntries(new Set([entry.id]))}
							>
								<svg viewBox="0 0 16 16" class="size-4" aria-hidden="true">
									<path d="M4 4l8 8M12 4l-8 8" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" />
								</svg>
							</button>
						</td>
					</tr>
				{:else}
					<tr>
						<td colspan="9" class="px-3 py-10 text-center text-muted">No entries yet.</td>
					</tr>
				{/each}
			</tbody>
		</table>
	</div>

	<button
		type="button"
		class="self-start rounded-md bg-ink px-4 py-2 text-sm font-medium text-page hover:opacity-90 focus-visible:ring-2 focus-visible:ring-accent focus-visible:ring-offset-2 focus-visible:ring-offset-page focus-visible:outline-none"
		onclick={addRow}
	>
		Add row
	</button>

</main>
