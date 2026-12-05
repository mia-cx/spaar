<script lang="ts">
	import { tick } from 'svelte';
	import { addEntries, type Entry, formatSigned, newEntry, removeEntries, spread } from '#lib/budget.js';
	import ColumnMenu from '#lib/ColumnMenu.svelte';
	import ColumnResizer from '#lib/ColumnResizer.svelte';
	import * as fields from '#lib/EntryFields.svelte';
	import { me, myEntries, netById } from '#lib/household.js';
	import { addRelated, lastRelated, undoRelated } from '#lib/related.js';
	import { arrange, columnLayout, columnWidths, moveColumn, setColumnWidth } from '#lib/view.js';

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

	/** Gross income whose tax is withheld: the per-month column shows its net. */
	const withheld = (entry: Entry) => entry.amount > 0 && (entry.tax === 'wage' || entry.tax === 'benefit');

	const tone = (amount: number) => (amount > 0 ? 'text-income' : amount < 0 ? 'text-spend' : 'text-muted');

	const field =
		'w-full rounded-md bg-transparent px-2 py-1.5 outline-none hover:bg-field focus-visible:bg-field focus-visible:ring-2 focus-visible:ring-accent';

	/** Every column, in default order, with its default width in px. */
	const COLUMNS = [
		{ key: 'party', label: 'To / from', width: 180, cell: fields.party },
		{ key: 'purpose', label: 'Purpose', width: 200, cell: fields.purpose },
		{ key: 'amount', label: 'Amount', width: 170, cell: fields.amount, end: true },
		{ key: 'tax', label: 'Tax', width: 200, cell: fields.taxation },
		{ key: 'beforeTax', label: 'Before tax', width: 130, cell: fields.beforeTax, end: true },
		{ key: 'every', label: 'Every', width: 170, cell: fields.frequency },
		{ key: 'date', label: 'Date', width: 150, cell: fields.date },
		{ key: 'category', label: 'Category', width: 150, cell: fields.category },
		{ key: 'visibility', label: 'Others see', width: 210, cell: fields.visibility },
		{ key: 'perMonth', label: 'Per month', width: 130, cell: perMonth, end: true }
	];
	/** The first of these that is shown stretches to fill the page width. */
	const FLEXIBLE = ['purpose', 'party', 'category'];
	const DELETE_WIDTH = 44;

	const arranged = $derived(arrange(COLUMNS, $columnLayout));
	const visible = $derived(arranged.filter((column) => !column.hidden));
	const flexible = $derived(FLEXIBLE.find((key) => visible.some((column) => column.key === key)));
	const widthOf = (column: (typeof COLUMNS)[number]) => $columnWidths[column.key] ?? column.width;
	const minWidth = $derived(visible.reduce((sum, column) => sum + widthOf(column), DELETE_WIDTH));

	let dragged = $state<string>();

	function drop(event: DragEvent, key: string) {
		event.preventDefault();
		if (!dragged || dragged === key) return;
		moveColumn(
			arranged.map((column) => column.key),
			dragged,
			arranged.findIndex((column) => column.key === key)
		);
		dragged = undefined;
	}
</script>

<svelte:head>
	<title>Entries · Household budget</title>
</svelte:head>

{#snippet perMonth(entry: Entry, _field: string)}
	{@const net = $netById.get(entry.id) ?? entry}
	<span class="block truncate px-2 text-right {tone(entry.amount)}" title={withheld(entry) ? 'Net, calculated from gross' : undefined}>
		{entry.estimate ? '≈ ' : ''}{formatSigned(spread(net))}
		{#if withheld(entry)}<span class="block text-xs text-muted">net</span>{/if}
	</span>
{/snippet}

<main class="flex flex-col gap-3">
	<div class="flex items-center justify-between gap-3">
		<h1 class="text-sm font-medium text-muted">Your entries</h1>
		<ColumnMenu columns={arranged} />
	</div>

	<div class="overflow-x-auto rounded-xl border border-line bg-surface">
		<table class="tabular w-full table-fixed text-sm" style:min-width="{minWidth}px">
			<colgroup>
				{#each visible as column (column.key)}
					<col style:width={column.key === flexible ? undefined : `${widthOf(column)}px`} />
				{/each}
				<col style:width="{DELETE_WIDTH}px" />
			</colgroup>
			<thead class="text-left text-muted">
				<tr class="border-b border-line">
					{#each visible as column (column.key)}
						<th
							class="relative px-3 py-2 font-medium {column.end ? 'text-right' : ''} {dragged === column.key ? 'opacity-50' : ''}"
							ondragover={(e) => e.preventDefault()}
							ondrop={(e) => drop(e, column.key)}
						>
							<span
								draggable="true"
								class="block cursor-grab truncate active:cursor-grabbing"
								title="Drag to reorder"
								role="presentation"
								ondragstart={(e) => {
									dragged = column.key;
									e.dataTransfer?.setData('text/plain', column.label);
								}}
								ondragend={() => (dragged = undefined)}
							>
								{column.label}
							</span>
							{#if column.key !== flexible}
								<ColumnResizer label={column.label} width={widthOf(column)} onresize={(width) => setColumnWidth(column.key, width)} />
							{/if}
						</th>
					{/each}
					<th><span class="sr-only">Delete</span></th>
				</tr>
			</thead>
			<tbody>
				{#each $myEntries as entry (entry.id)}
					<tr
						data-row={entry.id}
						class="border-b border-line last:border-0"
						onkeydown={(e) => onRowKeydown(e, entry)}
						onchange={() => addRelated(entry.id)}
					>
						{#each visible as column (column.key)}
							<td class="px-1 py-1">{@render column.cell(entry, field)}</td>
						{/each}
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
						<td colspan={visible.length + 1} class="px-3 py-10 text-center text-muted">No entries yet.</td>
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

	{#if $lastRelated}
		<div
			role="status"
			class="fixed inset-x-4 bottom-4 mx-auto flex max-w-md items-center gap-3 rounded-xl border border-line bg-surface px-4 py-3 text-sm shadow-xl"
		>
			<span class="mr-auto">Added {$lastRelated.ids.length} entries that usually come with {$lastRelated.source || 'this entry'}.</span>
			<button
				type="button"
				class="rounded-md px-2 py-1 font-medium text-accent hover:bg-field focus-visible:ring-2 focus-visible:ring-accent focus-visible:outline-none"
				onclick={undoRelated}
			>
				Undo
			</button>
			<button
				type="button"
				aria-label="Dismiss"
				class="grid size-7 place-items-center rounded-md text-muted hover:bg-field hover:text-ink focus-visible:ring-2 focus-visible:ring-accent focus-visible:outline-none"
				onclick={() => lastRelated.set(undefined)}
			>
				<svg viewBox="0 0 16 16" class="size-3.5" aria-hidden="true"><path d="M4 4l8 8M12 4l-8 8" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" /></svg>
			</button>
		</div>
	{/if}
</main>
