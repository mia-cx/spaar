<script lang="ts">
	import { tick } from 'svelte';
	import { SvelteSet } from 'svelte/reactivity';
	import {
		addEntries,
		addLine,
		type Entry,
		describeFrequency,
		displayCurrency,
		environment,
		projection,
		type EntryFields,
		formatMoney,
		formatSigned,
		isDerived,
		isRent,
		VISIBILITIES,
		type Line,
		type LineField,
		lineTotal,
		newEntry,
		removeEntries,
		removeLine,
		sharesOf,
		spread,
		updateEntry,
		updateLine
	} from '#lib/budget.js';
	import ColumnMenu from '#lib/ColumnMenu.svelte';
	import ColumnResizer from '#lib/ColumnResizer.svelte';
	import ShareDialog from '#lib/ShareDialog.svelte';
	import * as fields from '#lib/EntryFields.svelte';
	import { breakdownById, defaultCurrency, isAggregate, me, myEntries, netById, visibleEntries } from '#lib/household.js';
	import { isWithheld } from '#lib/nl/income.js';
	import { addRelated, lastRelated, undoRelated } from '#lib/related.js';
	import { arrangeEntries, type EntryGroup, GROUPABLE, type GroupBy, type GroupOrder, hold, SORTABLE, type SortBy } from '#lib/grouping.js';
	import {
		arrange,
		arrangeTable,
		columnLayout,
		columnWidths,
		entriesView,
		moveColumn,
		moveGroup,
		setColumnWidth,
		toggleGroup
	} from '#lib/view.js';
	import { wheelDigits } from '#lib/wheelDigits.js';

	/** Adds an empty row, with `fields` when it belongs in a group, and puts the cursor in it. */
	async function addRow(fields: EntryFields = {}, groupId?: string) {
		const entry = newEntry({ ...fields, owner: $me });
		addEntries([entry]);
		if (groupId && $entriesView.collapsed.includes(groupId)) toggleGroup(groupId);
		await tick();
		document.querySelector<HTMLInputElement>(`[data-row="${entry.id}"] input`)?.focus();
	}

	/** Enter in a group's last row starts a new one in that group, so a list can be typed without the mouse. */
	function onRowKeydown(event: KeyboardEvent, entry: Entry, group: EntryGroup) {
		if (event.key !== 'Enter' || group.entries.filter((other) => !isDerived(other)).at(-1)?.id !== entry.id) return;
		(event.target as HTMLElement).dispatchEvent(new Event('change', { bubbles: true }));
		addRow(group.fields);
	}

	/** An entry per month as the table shows it: gross income as its net. */
	const perMonthOf = (entry: Entry) => spread($netById.get(entry.id) ?? entry);
	/** What the app works out for the current member, like toeslagen and tax to set aside: shown read-only beside their entries. */
	const calculated = $derived($visibleEntries.filter((entry) => isDerived(entry) && !isAggregate(entry) && entry.owner === $me));
	const live = $derived(arrangeEntries([...$myEntries, ...calculated], $entriesView, perMonthOf));
	/** The arrangement when focus entered the table: rows keep their place while being edited, and settle when focus leaves. */
	let held = $state.raw<EntryGroup[]>();
	const groups = $derived(held ? hold(live, held) : live);
	const grouped = $derived($entriesView.group !== 'none');
	/** Entries the projection changed or added, marked while it is shown. */
	const projected = $derived(new Set($environment === 'projected' ? Object.keys($projection.changed) : []));
	/** Money in and out per month across every row, calculated ones included. */
	const monthTotal = $derived(
		live.flatMap((group) => group.entries).reduce(
			(sum, entry) => {
				const amount = perMonthOf(entry);
				return amount > 0 ? { ...sum, in: sum.in + amount } : { ...sum, out: sum.out - amount };
			},
			{ in: 0, out: 0 }
		)
	);
	const groupId = (group: EntryGroup) => `${$entriesView.group}:${group.key}`;

	function release(event: FocusEvent) {
		if (!(event.currentTarget as HTMLElement).contains(event.relatedTarget as Node | null)) held = undefined;
	}

	/** Moves group `key` to place `to` among the groups shown; `focus` names the move button to keep focus on. */
	async function shiftGroup(key: string, to: number, focus?: string) {
		moveGroup(groups.map((group) => group.key), key, to);
		held = undefined;
		await tick();
		if (focus) document.querySelector<HTMLElement>(`[data-group="${CSS.escape(key)}"] [data-move="${focus}"]`)?.focus();
	}

	let draggedGroup = $state<string>();

	/** The row menu: right-click a row, or press the menu key in it. Text fields keep the browser's own menu, as does Shift+right-click. */
	let rowMenu = $state<HTMLElement>();
	let menuAt = $state<{ id: string; x: number; y: number }>();
	const menuEntry = $derived(menuAt && $myEntries.find((entry) => entry.id === menuAt!.id));
	const MENU_WIDTH = 224;

	async function openMenu(event: MouseEvent, entry: Entry) {
		const target = event.target as HTMLElement;
		if (event.shiftKey || target.matches('input:not([type=number]), textarea')) return;
		event.preventDefault();
		// The menu key fires without a pointer position; open below the focused field instead.
		const box = target.getBoundingClientRect();
		const [x, y] = event.clientX || event.clientY ? [event.clientX, event.clientY] : [box.left, box.bottom];
		menuAt = { id: entry.id, x: Math.min(x, innerWidth - MENU_WIDTH - 8), y };
		await tick();
		rowMenu?.showPopover();
		rowMenu?.querySelector('button')?.focus();
	}

	/** The expense whose Share with… dialog is open. */
	let sharing = $state<string>();

	function toggleEstimate(entry: Entry) {
		updateEntry(entry.id, { estimate: !entry.estimate });
		rowMenu?.hidePopover();
	}

	function dropGroup(event: DragEvent, key: string) {
		if (!draggedGroup) return;
		event.preventDefault();
		if (draggedGroup !== key) shiftGroup(draggedGroup, groups.findIndex((group) => group.key === key));
		draggedGroup = undefined;
	}

	const GROUP_ORDERS: Record<GroupOrder, string> = { ascending: 'Ascending', descending: 'Descending', custom: 'Your order' };

	/** Gross income whose tax is withheld: the per-month column shows its net. */
	const withheld = (entry: Entry) => entry.amount > 0 && isWithheld(entry);

	/** Rows whose breakdown is open: deductions, tax and net for gross income; parts for expenses. */
	const expanded = new SvelteSet<string>();
	const toggle = (id: string) => (expanded.has(id) ? expanded.delete(id) : expanded.add(id));

	async function newLine(entry: Entry, field: LineField) {
		const id = addLine(entry.id, field);
		await tick();
		document.querySelector<HTMLInputElement>(`[data-line="${id}"] input`)?.focus();
	}

	/** What is left of an expense after its parts: for rent, the bare rent. */
	const restOf = (entry: Entry) => -(Math.abs(entry.amount) - lineTotal(entry.parts));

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
		{ key: 'account', label: 'Account', width: 160, cell: fields.account },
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

	const groupOptions = $derived(COLUMNS.filter((column) => GROUPABLE.includes(column.key)));
	const sortOptions = $derived(COLUMNS.filter((column) => SORTABLE.includes(column.key as SortBy)));
	const select =
		'rounded-md bg-field px-2 py-1.5 text-ink outline-none focus-visible:ring-2 focus-visible:ring-accent';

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
	{@const shared = sharesOf(entry).reduce((sum, [, amount]) => sum + amount, 0)}
	<span class="block truncate px-2 text-right {tone(entry.amount)}" title={withheld(entry) ? 'Net, calculated from gross' : undefined}>
		{entry.estimate ? '≈ ' : ''}{formatSigned(spread(net))}
		{#if withheld(entry)}
			<span class="block text-xs text-muted">net</span>
		{:else if shared}
			<span class="block text-xs text-muted">yours {formatSigned(spread({ ...net, amount: (net.amount / entry.amount) * (entry.amount + shared) }))}</span>
		{/if}
	</span>
{/snippet}

<!--
	One line of an entry's breakdown, per payment: an editable deduction or part (`own`), a line
	with its own editor (`edit`: tax withheld, bare rent), or a calculated line such as net pay. Its
	name sits in the stretching column, its amount under Amount, with the sign on the left like the
	entry's own amount.
-->
{#snippet line(
	entry: Entry,
	amount: number,
	label: string,
	own?: { line: Line; field: LineField },
	edit?: { value: number | undefined; hint: number; title: string; set: (value: number | undefined) => void }
)}
	{@const isTotal = !own && amount > 0}
	{@const toDisplay = $breakdownById.get(entry.id)?.toDisplay ?? ($netById.get(entry.id)?.amount ?? entry.amount) / (entry.amount || 1)}
	<tr class="border-b border-line bg-field/40 text-muted" data-line={own?.line.id}>
		<td></td>
		{#each visible as column (column.key)}
			<td class="px-1 py-0.5">
				{#if column.key === labelKey}
					{#if own}
						<input
							aria-label="Name of {own.field === 'parts' ? 'part of' : 'deduction from'} {entry.purpose || 'this entry'}"
							placeholder={own.field === 'parts' ? 'Service costs' : 'Pension'}
							class="{field} pl-7 text-ink"
							value={own.line.label}
							oninput={(e) => updateLine(entry.id, own.field, own.line.id, { label: e.currentTarget.value })}
						/>
					{:else}
						<span class="block truncate px-2 py-1.5 pl-7 {isTotal ? 'font-medium text-ink' : ''}">{label}</span>
					{/if}
				{:else if column.key === 'amount'}
					<span class="flex items-center gap-0.5 font-mono {amount > 0 ? 'text-income' : 'text-spend'}">
						<span class="grid size-7 shrink-0 place-items-center" aria-hidden="true">{amount > 0 ? '+' : '−'}</span>
						<span class="ml-auto"></span>
						{#if own}
							<input
								aria-label="Amount of {own.line.label || 'this line'} per payment"
								type="number"
								{@attach wheelDigits}
								min="0"
								step="0.01"
								inputmode="decimal"
								placeholder="0.00"
								class="{field.replace('w-full', '')} min-w-[6ch] text-right font-mono [field-sizing:content]"
								value={own.line.amount ? own.line.amount.toFixed(2) : ''}
								onchange={(e) => updateLine(entry.id, own.field, own.line.id, { amount: Math.abs(e.currentTarget.valueAsNumber || 0) })}
							/>
						{:else if edit}
							<input
								aria-label="{label} per payment"
								title={edit.title}
								type="number"
								{@attach wheelDigits}
								min="0"
								step="0.01"
								inputmode="decimal"
								placeholder={edit.hint.toFixed(2)}
								class="{field.replace('w-full', '')} min-w-[6ch] text-right font-mono [field-sizing:content]"
								value={edit.value === undefined ? '' : edit.value.toFixed(2)}
								onchange={(e) => edit.set(e.currentTarget.value === '' ? undefined : Math.abs(e.currentTarget.valueAsNumber))}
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
						<span class="px-1 text-xs text-muted" aria-hidden="true">{entry.currency ?? $defaultCurrency}</span>
					</span>
				{:else if column.key === 'perMonth'}
					<span class="block truncate px-2 text-right {amount > 0 ? 'text-income' : 'text-spend'} {isTotal ? 'font-medium' : ''}">
						{formatSigned(spread({ ...entry, amount: amount * toDisplay }))}
					</span>
				{/if}
			</td>
		{/each}
		<td class="px-1 py-0.5">
			{#if own}
				<button
					type="button"
					aria-label="Delete {own.line.label || 'this line'}"
					class="grid size-8 place-items-center rounded-md text-muted hover:bg-field hover:text-ink focus-visible:ring-2 focus-visible:ring-accent focus-visible:outline-none"
					onclick={() => removeLine(entry.id, own.field, own.line.id)}
				>
					<svg viewBox="0 0 16 16" class="size-4" aria-hidden="true">
						<path d="M4 4l8 8M12 4l-8 8" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" />
					</svg>
				</button>
			{/if}
		</td>
	</tr>
{/snippet}

<!-- A row the app calculated, like a toeslag: read-only, in the display currency. -->
{#snippet calculatedRow(entry: Entry)}
	{@const text: Record<string, string> = {
		party: entry.party,
		purpose: entry.purpose,
		every: describeFrequency(entry),
		date: new Date(`${entry.date}T00:00:00`).toLocaleDateString('en-GB', { day: 'numeric', month: 'short' }),
		category: entry.category,
		account: entry.account ?? '',
		visibility: VISIBILITIES[entry.visibility]
	}}
	<tr data-row={entry.id} class="border-b border-line">
		<td></td>
		{#each visible as column (column.key)}
			<td class="px-1 py-1">
				{#if column.key === 'perMonth'}
					{@render perMonth(entry, field)}
				{:else if column.key === 'amount'}
					<span class="flex items-center gap-0.5 font-mono {tone(entry.amount)}">
						<span class="grid size-7 shrink-0 place-items-center" aria-hidden="true">{entry.amount > 0 ? '+' : '−'}</span>
						<span class="ml-auto px-2 py-1.5">{Math.abs(entry.amount).toFixed(2)}</span>
						<span class="px-1 text-xs text-muted">{$displayCurrency}</span>
					</span>
				{:else if column.key === 'tax'}
					<span class="block px-2 py-1.5"><span class="rounded-full bg-field px-2 py-0.5 text-xs text-muted">Calculated</span></span>
				{:else}
					<span class="block truncate px-2 py-1.5 text-muted {column.end ? 'text-right font-mono' : ''}">{text[column.key]}</span>
				{/if}
			</td>
		{/each}
		<td></td>
	</tr>
{/snippet}

<!--
	A group's heading row: fold it open or shut, how many entries it holds, their total per month
	under Per month, and a button that adds an entry already in the group.
-->
{#snippet groupHeader(group: EntryGroup, shut: boolean)}
	{@const at = visible.findIndex((column) => column.key === 'perMonth')}
	{@const total = group.entries.reduce((sum, entry) => sum + perMonthOf(entry), 0)}
	{@const place = groups.indexOf(group)}
	<tr
		data-group={group.key}
		class="border-b border-line bg-field/50 {draggedGroup === group.key ? 'opacity-50' : ''}"
		ondragover={(e) => draggedGroup && e.preventDefault()}
		ondrop={(e) => dropGroup(e, group.key)}
	>
		<th scope="rowgroup" colspan={1 + (at === -1 ? visible.length : at)} class="py-1 pl-1 text-left font-medium">
			<span
				class="flex cursor-grab items-center gap-1 active:cursor-grabbing"
				draggable="true"
				title="Drag to reorder groups"
				role="presentation"
				ondragstart={(e) => {
					draggedGroup = group.key;
					e.dataTransfer?.setData('text/plain', group.label);
				}}
				ondragend={() => (draggedGroup = undefined)}
			>
				<button
					type="button"
					aria-expanded={!shut}
					class="flex items-center gap-2 rounded-md py-1 pr-2 text-ink hover:bg-field focus-visible:ring-2 focus-visible:ring-accent focus-visible:outline-none"
					onclick={() => toggleGroup(groupId(group))}
				>
					<span class="grid size-7 place-items-center text-muted">
						<svg viewBox="0 0 16 16" class="size-3.5 transition-transform {shut ? '' : 'rotate-90'}" aria-hidden="true">
							<path d="M6 4l4 4-4 4" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round" />
						</svg>
					</span>
					{group.label}
					<span class="rounded-full bg-field px-2 text-xs font-normal text-muted">{group.entries.length}</span>
				</button>
				{#if Object.keys(group.fields).length}
					<button
						type="button"
						aria-label="Add entry to {group.label}"
						title="Add entry"
						class="grid size-7 place-items-center rounded-md text-muted hover:bg-field hover:text-ink focus-visible:ring-2 focus-visible:ring-accent focus-visible:outline-none"
						onclick={() => addRow(group.fields, groupId(group))}
					>
						<svg viewBox="0 0 16 16" class="size-3.5" aria-hidden="true">
							<path d="M8 3v10M3 8h10" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" />
						</svg>
					</button>
				{/if}
				{#if $entriesView.groupOrder === 'custom'}
					{#each [{ name: 'up', step: -1, path: 'M4 10l4-4 4 4' }, { name: 'down', step: 1, path: 'M4 6l4 4 4-4' }] as move (move.name)}
						<button
							type="button"
							data-move={move.name}
							aria-label="Move {group.label} {move.name}"
							disabled={place + move.step < 0 || place + move.step >= groups.length}
							class="grid size-7 place-items-center rounded-md text-muted hover:bg-field hover:text-ink focus-visible:ring-2 focus-visible:ring-accent focus-visible:outline-none disabled:opacity-30 disabled:hover:bg-transparent"
							onclick={() => shiftGroup(group.key, place + move.step, move.name)}
						>
							<svg viewBox="0 0 16 16" class="size-3.5" aria-hidden="true">
								<path d={move.path} fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round" />
							</svg>
						</button>
					{/each}
				{/if}
			</span>
		</th>
		{#if at !== -1}
			<td class="truncate px-3 text-right font-medium {tone(total)}">{formatSigned(total)}</td>
			{#if visible.length - at - 1 > 0}<td colspan={visible.length - at - 1}></td>{/if}
		{/if}
		<td></td>
	</tr>
{/snippet}

<!-- The row that adds a deduction or part to an open breakdown, its button in the stretching column. -->
{#snippet addLineRow(entry: Entry, field: LineField, label: string)}
	<tr class="border-b border-line bg-field/40">
		<td></td>
		{#each visible as column (column.key)}
			<td class="px-1 py-1">
				{#if column.key === labelKey}
					<button
						type="button"
						class="ml-5 rounded-md px-2 py-1 text-muted hover:bg-field hover:text-ink focus-visible:ring-2 focus-visible:ring-accent focus-visible:outline-none"
						onclick={() => newLine(entry, field)}
					>
						{label}
					</button>
				{/if}
			</td>
		{/each}
		<td></td>
	</tr>
{/snippet}

<main class="flex flex-col gap-3">
	<div class="flex flex-wrap items-center justify-between gap-3">
		<h1 class="text-sm font-medium text-muted">Your entries</h1>
		<div class="flex flex-wrap items-center gap-2 text-sm">
			<label class="flex items-center gap-2 text-muted">
				Group by
				<select class={select} value={$entriesView.group} onchange={(e) => arrangeTable({ group: e.currentTarget.value as GroupBy })}>
					<option value="none">Nothing</option>
					<option value="direction">Income or spending</option>
					{#each groupOptions as column (column.key)}
						<option value={column.key}>{column.key === 'date' ? 'Month' : column.label}</option>
					{/each}
				</select>
			</label>
			{#if grouped}
				<select
					aria-label="Order of groups"
					class={select}
					value={$entriesView.groupOrder}
					onchange={(e) => arrangeTable({ groupOrder: e.currentTarget.value as GroupOrder })}
				>
					{#each Object.entries(GROUP_ORDERS) as [value, label] (value)}
						<option {value}>{label}</option>
					{/each}
				</select>
			{/if}
			<label class="flex items-center gap-2 text-muted">
				Sort by
				<select class={select} value={$entriesView.sort} onchange={(e) => arrangeTable({ sort: e.currentTarget.value as SortBy })}>
					<option value="none">Order added</option>
					{#each sortOptions as column (column.key)}
						<option value={column.key}>{column.label}</option>
					{/each}
				</select>
			</label>
			{#if $entriesView.sort !== 'none'}
				<button
					type="button"
					aria-label="Descending"
					aria-pressed={$entriesView.descending}
					title={$entriesView.descending ? 'High to low, Z to A' : 'Low to high, A to Z'}
					class="grid size-8 place-items-center rounded-md text-muted hover:bg-field hover:text-ink focus-visible:ring-2 focus-visible:ring-accent focus-visible:outline-none"
					onclick={() => arrangeTable({ descending: !$entriesView.descending })}
				>
					<svg viewBox="0 0 16 16" class="size-4 transition-transform {$entriesView.descending ? 'rotate-180' : ''}" aria-hidden="true">
						<path d="M8 13V3M4 7l4-4 4 4" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round" />
					</svg>
				</button>
			{/if}
			<ColumnMenu columns={arranged} />
		</div>
	</div>

	<div class="relative overflow-x-auto rounded-xl border border-line bg-surface">
		<table
			class="tabular w-full table-fixed text-sm [&>tbody:last-child>tr:last-child]:border-0"
			style:min-width="{minWidth}px"
			onfocusin={() => (held ??= groups)}
			onfocusout={release}
		>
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
			{#each groups as group (group.key)}
				{@const shut = grouped && $entriesView.collapsed.includes(groupId(group))}
				<tbody>
				{#if grouped}
					{@render groupHeader(group, shut)}
				{/if}
				{#each shut ? [] : group.entries as entry (entry.id)}
					{#if isDerived(entry)}
						{@render calculatedRow(entry)}
					{:else}
					{@const split = $breakdownById.get(entry.id)}
					{@const open = (Boolean(split) || entry.amount < 0) && expanded.has(entry.id)}
					<tr
						data-row={entry.id}
						class="border-b border-line"
						onkeydown={(e) => onRowKeydown(e, entry, group)}
						onchange={() => addRelated(entry.id)}
						oncontextmenu={(e) => openMenu(e, entry)}
					>
						<td class="pl-1 {projected.has(entry.id) ? 'shadow-[inset_3px_0_var(--color-accent)]' : ''}">
							{#if projected.has(entry.id)}<span class="sr-only">Changed in the projection.</span>{/if}
							{#if split || entry.amount < 0}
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
					{#if open && split}
						{#if isWithheld(entry)}
							{#each entry.deductions ?? [] as own (own.id)}
								{@render line(entry, -own.amount, '', { line: own, field: 'deductions' })}
							{/each}
							{@render addLineRow(entry, 'deductions', 'Add deduction before tax')}
						{/if}
						{#if isWithheld(entry)}
							{@render line(entry, -split.tax, 'Tax withheld', undefined, {
								value: entry.withheld,
								hint: split.estimatedTax,
								title: `Type the amount from your payslip, or leave empty for the calculated ${split.estimatedTax.toFixed(2)}`,
								set: (withheld) => updateEntry(entry.id, { withheld })
							})}
						{:else}
							{@render line(entry, -split.tax, 'Tax to set aside')}
						{/if}
						{@render line(entry, split.net, isWithheld(entry) ? 'Net pay' : 'Left after tax')}
					{:else if open}
						{#each entry.parts ?? [] as own (own.id)}
							{@render line(entry, -own.amount, '', { line: own, field: 'parts' })}
						{/each}
						{@render addLineRow(entry, 'parts', 'Add part')}
						{@render line(entry, restOf(entry), isRent(entry) ? 'Bare rent (kale huur)' : 'Rest', undefined, {
							value: Math.abs(restOf(entry)),
							hint: Math.abs(restOf(entry)),
							title: 'Type this part and the total follows: it is this plus the parts above.',
							set: (rest) => rest !== undefined && updateEntry(entry.id, { amount: -(rest + lineTotal(entry.parts)) })
						})}
					{/if}
					{/if}
				{/each}
				</tbody>
			{/each}
			{#if !$myEntries.length}
				<tbody>
					<tr>
						<td colspan={visible.length + 2} class="px-3 py-10 text-center text-muted">No entries yet.</td>
					</tr>
				</tbody>
			{:else}
				<tfoot>
					<tr class="border-t border-line bg-field/50 font-medium">
						<td></td>
						{#each visible as column (column.key)}
							<td class="px-1 py-2">
								{#if column.key === 'perMonth'}
									<span class="block truncate px-2 text-right {tone(monthTotal.in - monthTotal.out)}">{formatSigned(monthTotal.in - monthTotal.out)}</span>
								{:else if column.key === labelKey}
									<span class="flex flex-wrap items-baseline gap-x-3 px-2">
										Total per month
										<span class="text-xs font-normal text-muted">
											<span class="text-income">{formatMoney(monthTotal.in)}</span> in ·
											<span class="text-spend">{formatMoney(monthTotal.out)}</span> out
										</span>
									</span>
								{/if}
							</td>
						{/each}
						<td></td>
					</tr>
				</tfoot>
			{/if}
		</table>
	</div>

	<button
		type="button"
		class="self-start rounded-md bg-ink px-4 py-2 text-sm font-medium text-page hover:opacity-90 focus-visible:ring-2 focus-visible:ring-accent focus-visible:ring-offset-2 focus-visible:ring-offset-page focus-visible:outline-none"
		onclick={() => addRow()}
	>
		Add row
	</button>

	<div
		bind:this={rowMenu}
		popover
		role="menu"
		aria-label="Entry"
		class="fixed m-0 rounded-xl border border-line bg-surface p-1 text-sm text-ink shadow-xl"
		style:inset="auto"
		style:left="{menuAt?.x ?? 0}px"
		style:top="{menuAt?.y ?? 0}px"
		style:width="{MENU_WIDTH}px"
		ontoggle={(e) => e.newState === 'closed' && (menuAt = undefined)}
	>
		{#if menuEntry}
			<button
				type="button"
				role="menuitemcheckbox"
				aria-checked={Boolean(menuEntry.estimate)}
				class="flex w-full items-center gap-2 rounded-md px-2 py-1.5 text-left hover:bg-field focus-visible:bg-field focus-visible:outline-none"
				onclick={() => toggleEstimate(menuEntry)}
			>
				<span class="w-4 text-center text-muted" aria-hidden="true">≈</span>
				<span class="mr-auto">Estimate</span>
				{#if menuEntry.estimate}
					<svg viewBox="0 0 16 16" class="size-4 text-accent" aria-hidden="true">
						<path d="M3.5 8.5l3 3 6-7" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round" />
					</svg>
				{/if}
			</button>
			{#if menuEntry.amount < 0}
				<button
					type="button"
					role="menuitem"
					class="flex w-full items-center gap-2 rounded-md px-2 py-1.5 text-left hover:bg-field focus-visible:bg-field focus-visible:outline-none"
					onclick={() => {
						sharing = menuEntry.id;
						rowMenu?.hidePopover();
					}}
				>
					<svg viewBox="0 0 16 16" class="size-4 text-muted" aria-hidden="true">
						<circle cx="5" cy="6" r="2" fill="none" stroke="currentColor" stroke-width="1.4" />
						<circle cx="11" cy="6" r="2" fill="none" stroke="currentColor" stroke-width="1.4" />
						<path d="M1.5 13c.5-2 2-3 3.5-3s3 1 3.5 3M7.5 13c.5-2 2-3 3.5-3s3 1 3.5 3" fill="none" stroke="currentColor" stroke-width="1.4" stroke-linecap="round" />
					</svg>
					<span class="mr-auto">{menuEntry.shares ? 'Shared with…' : 'Share with…'}</span>
				</button>
			{/if}
		{/if}
	</div>

	{#if sharing}
		<ShareDialog id={sharing} onclose={() => (sharing = undefined)} />
	{/if}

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
