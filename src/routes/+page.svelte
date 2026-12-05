<script lang="ts">
	import { tick } from 'svelte';
	import { SvelteSet } from 'svelte/reactivity';
	import {
		addDeduction,
		addEntries,
		type Deduction,
		type Entry,
		formatSigned,
		newEntry,
		removeDeduction,
		removeEntries,
		spread,
		updateDeduction
	} from '#lib/budget.js';
	import ColumnMenu from '#lib/ColumnMenu.svelte';
	import ColumnResizer from '#lib/ColumnResizer.svelte';
	import * as fields from '#lib/EntryFields.svelte';
	import { breakdownById, me, myEntries, netById } from '#lib/household.js';
	import { isWithheld } from '#lib/nl/income.js';
	import { addRelated, lastRelated, undoRelated } from '#lib/related.js';
	import { arrange, columnLayout, columnWidths, moveColumn, setColumnWidth } from '#lib/view.js';
	import { wheelDigits } from '#lib/wheelDigits.js';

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
	const withheld = (entry: Entry) => entry.amount > 0 && isWithheld(entry);

	/** Gross income rows whose breakdown (deductions, tax, net) is open. */
	const expanded = new SvelteSet<string>();
	const toggle = (id: string) => (expanded.has(id) ? expanded.delete(id) : expanded.add(id));

	async function newDeduction(entry: Entry) {
		const id = addDeduction(entry.id);
		await tick();
		document.querySelector<HTMLInputElement>(`[data-deduction="${id}"] input`)?.focus();
	}

	const tone = (amount: number) => (amount > 0 ? 'text-income' : amount < 0 ? 'text-spend' : 'text-muted');

	const field =
		'w-full rounded-md bg-transparent px-2 py-1.5 outline-none hover:bg-field focus-visible:bg-field focus-visible:ring-2 focus-visible:ring-accent';

	/** Every column, in default order, with its default width in px. */
	const COLUMNS = [
		{ key: 'party', label: 'To / from', width: 180, cell: fields.party },
		{ key: 'purpose', label: 'Purpose', width: 200, cell: fields.purpose },
		{ key: 'amount', label: 'Amount', width: 170, cell: fields.amount, end: true },
		{ key: 'tax', label: 'Tax', width: 200, cell: fields.taxation },
		{ key: 'every', label: 'Every', width: 170, cell: fields.frequency },
		{ key: 'date', label: 'Date', width: 150, cell: fields.date },
		{ key: 'category', label: 'Category', width: 150, cell: fields.category },
		{ key: 'visibility', label: 'Others see', width: 210, cell: fields.visibility },
		{ key: 'perMonth', label: 'Per month', width: 130, cell: perMonth, end: true }
	];
	/** The first of these that is shown stretches to fill the page width. */
	const FLEXIBLE = ['purpose', 'party', 'category'];
	const DELETE_WIDTH = 44;
	const TOGGLE_WIDTH = 36;

	const arranged = $derived(arrange(COLUMNS, $columnLayout));
	const visible = $derived(arranged.filter((column) => !column.hidden));
	const flexible = $derived(FLEXIBLE.find((key) => visible.some((column) => column.key === key)));
	const widthOf = (column: (typeof COLUMNS)[number]) => $columnWidths[column.key] ?? column.width;
	const minWidth = $derived(visible.reduce((sum, column) => sum + widthOf(column), DELETE_WIDTH + TOGGLE_WIDTH));
	/** Breakdown lines put their name in the stretching column and their amount under Amount. */
	const labelKey = $derived(flexible ?? visible[0]?.key);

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

<!--
	One line of a gross income's breakdown, per payment: an editable deduction, or the
	calculated tax or net. Its name sits in the stretching column, its amount under Amount.
-->
{#snippet line(entry: Entry, amount: number, label: string, deduction?: Deduction)}
	{@const isTotal = !deduction && amount > 0}
	<tr class="border-b border-line bg-field/40 text-muted" data-deduction={deduction?.id}>
		<td></td>
		{#each visible as column (column.key)}
			<td class="px-1 py-0.5">
				{#if column.key === labelKey}
					{#if deduction}
						<input
							aria-label="Name of deduction from {entry.purpose || 'this income'}"
							placeholder="Pension"
							class="{field} pl-7 text-ink"
							value={deduction.label}
							oninput={(e) => updateDeduction(entry.id, deduction.id, { label: e.currentTarget.value })}
						/>
					{:else}
						<span class="block truncate px-2 py-1.5 pl-7 {isTotal ? 'font-medium text-ink' : ''}">{label}</span>
					{/if}
				{:else if column.key === 'amount'}
					<span class="flex items-center justify-end gap-0.5 font-mono {amount > 0 ? 'text-income' : 'text-spend'}">
						<span class="grid size-7 place-items-center" aria-hidden="true">{amount > 0 ? '+' : '−'}</span>
						{#if deduction}
							<input
								aria-label="Amount of {deduction.label || 'deduction'} per payment"
								type="number"
								{@attach wheelDigits}
								min="0"
								step="0.01"
								inputmode="decimal"
								placeholder="0.00"
								class="{field.replace('w-full', '')} min-w-[6ch] text-right font-mono [field-sizing:content]"
								value={deduction.amount ? deduction.amount.toFixed(2) : ''}
								onchange={(e) => updateDeduction(entry.id, deduction.id, { amount: Math.abs(e.currentTarget.valueAsNumber || 0) })}
							/>
						{:else}
							<!-- Read-only number field, so it is formatted exactly like the editable amounts. -->
							<input
								type="number"
								readonly
								tabindex="-1"
								aria-label="{label} per payment"
								class="min-w-[6ch] bg-transparent px-2 py-1.5 text-right font-mono outline-none [field-sizing:content] {isTotal ? 'font-medium' : ''}"
								value={Math.abs(amount).toFixed(2)}
							/>
						{/if}
					</span>
				{:else if column.key === 'perMonth'}
					<span class="block truncate px-2 text-right {amount > 0 ? 'text-income' : 'text-spend'} {isTotal ? 'font-medium' : ''}">
						{formatSigned(spread({ ...entry, amount: amount * ($breakdownById.get(entry.id)?.toDisplay ?? 1) }))}
					</span>
				{/if}
			</td>
		{/each}
		<td class="px-1 py-0.5">
			{#if deduction}
				<button
					type="button"
					aria-label="Delete deduction {deduction.label}"
					class="grid size-8 place-items-center rounded-md text-muted hover:bg-field hover:text-ink focus-visible:ring-2 focus-visible:ring-accent focus-visible:outline-none"
					onclick={() => removeDeduction(entry.id, deduction.id)}
				>
					<svg viewBox="0 0 16 16" class="size-4" aria-hidden="true">
						<path d="M4 4l8 8M12 4l-8 8" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" />
					</svg>
				</button>
			{/if}
		</td>
	</tr>
{/snippet}

<main class="flex flex-col gap-3">
	<div class="flex items-center justify-between gap-3">
		<h1 class="text-sm font-medium text-muted">Your entries</h1>
		<ColumnMenu columns={arranged} />
	</div>

	<div class="overflow-x-auto rounded-xl border border-line bg-surface">
		<table class="tabular w-full table-fixed text-sm" style:min-width="{minWidth}px">
			<colgroup>
				<col style:width="{TOGGLE_WIDTH}px" />
				{#each visible as column (column.key)}
					<col style:width={column.key === flexible ? undefined : `${widthOf(column)}px`} />
				{/each}
				<col style:width="{DELETE_WIDTH}px" />
			</colgroup>
			<thead class="text-left text-muted">
				<tr class="border-b border-line">
					<th><span class="sr-only">Breakdown</span></th>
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
					{@const split = $breakdownById.get(entry.id)}
					{@const open = Boolean(split) && expanded.has(entry.id)}
					<tr
						data-row={entry.id}
						class="border-b border-line last:border-0"
						onkeydown={(e) => onRowKeydown(e, entry)}
						onchange={() => addRelated(entry.id)}
					>
						<td class="pl-1">
							{#if split}
								<button
									type="button"
									aria-expanded={open}
									aria-label="Breakdown of {entry.purpose || entry.party || 'this income'}"
									class="grid size-7 place-items-center rounded-md text-muted hover:bg-field hover:text-ink focus-visible:ring-2 focus-visible:ring-accent focus-visible:outline-none"
									onclick={() => toggle(entry.id)}
								>
									<svg viewBox="0 0 16 16" class="size-3.5 transition-transform {open ? 'rotate-90' : ''}" aria-hidden="true">
										<path d="M6 4l4 4-4 4" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round" />
									</svg>
								</button>
							{/if}
						</td>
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
					{#if split && open}
						{#if isWithheld(entry)}
							{#each entry.deductions ?? [] as deduction (deduction.id)}
								{@render line(entry, -deduction.amount, '', deduction)}
							{/each}
							<tr class="border-b border-line bg-field/40">
								<td></td>
								{#each visible as column (column.key)}
									<td class="px-1 py-1">
										{#if column.key === labelKey}
											<button
												type="button"
												class="ml-5 rounded-md px-2 py-1 text-muted hover:bg-field hover:text-ink focus-visible:ring-2 focus-visible:ring-accent focus-visible:outline-none"
												onclick={() => newDeduction(entry)}
											>
												Add deduction before tax
											</button>
										{/if}
									</td>
								{/each}
								<td></td>
							</tr>
						{/if}
						{@render line(entry, -split.tax, isWithheld(entry) ? 'Tax withheld' : 'Tax to set aside')}
						{@render line(entry, split.net, isWithheld(entry) ? 'Net pay' : 'Left after tax')}
					{/if}
				{:else}
					<tr>
						<td colspan={visible.length + 2} class="px-3 py-10 text-center text-muted">No entries yet.</td>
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
