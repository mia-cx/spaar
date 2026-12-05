<script lang="ts">
	import { tick } from 'svelte';
	import {
		addEntries,
		categories,
		entries,
		type Entry,
		formatSigned,
		newEntry,
		removeEntries,
		spread,
		UNITS,
		updateEntry
	} from '#lib/budget.js';

	async function addRow() {
		const entry = newEntry();
		addEntries([entry]);
		await tick();
		document.querySelector<HTMLInputElement>(`[data-row="${entry.id}"] input`)?.focus();
	}

	/** Enter in the last row starts a new one, so a list can be typed without the mouse. */
	function onRowKeydown(event: KeyboardEvent, entry: Entry) {
		if (event.key !== 'Enter' || $entries.at(-1)?.id !== entry.id) return;
		(event.target as HTMLElement).dispatchEvent(new Event('change', { bubbles: true }));
		addRow();
	}

	const tone = (amount: number) => (amount > 0 ? 'text-income' : amount < 0 ? 'text-spend' : 'text-muted');

	const field =
		'w-full rounded-md bg-transparent px-2 py-1.5 outline-none hover:bg-field focus-visible:bg-field focus-visible:ring-2 focus-visible:ring-accent';
</script>

<svelte:head>
	<title>Entries · Budget</title>
</svelte:head>

<main class="flex flex-col gap-3">
	<h1 class="sr-only">Entries</h1>
	<div class="overflow-x-auto rounded-xl border border-line bg-surface">
		<table class="tabular w-full min-w-[60rem] text-sm">
			<thead class="text-left text-muted">
				<tr class="border-b border-line">
					<th class="px-3 py-2 font-medium">Who</th>
					<th class="px-3 py-2 font-medium">Purpose</th>
					<th class="w-32 px-3 py-2 text-right font-medium">Amount</th>
					<th class="w-44 px-3 py-2 font-medium">Every</th>
					<th class="w-36 px-3 py-2 font-medium">Date</th>
					<th class="w-40 px-3 py-2 font-medium">Category</th>
					<th class="w-32 px-3 py-2 text-right font-medium">Per month</th>
					<th class="w-10"><span class="sr-only">Delete</span></th>
				</tr>
			</thead>
			<tbody>
				{#each $entries as entry (entry.id)}
					{@const name = entry.party || entry.purpose || 'this row'}
					<tr data-row={entry.id} class="border-b border-line last:border-0" onkeydown={(e) => onRowKeydown(e, entry)}>
						<td class="px-1 py-1">
							<input
								aria-label="Who"
								class={field}
								value={entry.party}
								oninput={(e) => updateEntry(entry.id, { party: e.currentTarget.value })}
							/>
						</td>
						<td class="px-1 py-1">
							<input
								aria-label="Purpose"
								class={field}
								value={entry.purpose}
								oninput={(e) => updateEntry(entry.id, { purpose: e.currentTarget.value })}
							/>
						</td>
						<td class="px-1 py-1">
							<input
								aria-label="Amount for {name}"
								type="number"
								step="0.01"
								inputmode="decimal"
								placeholder="-0.00"
								class="{field} text-right {tone(entry.amount)}"
								value={entry.amount || ''}
								onchange={(e) => updateEntry(entry.id, { amount: e.currentTarget.valueAsNumber || 0 })}
							/>
						</td>
						<td class="px-1 py-1">
							<div class="flex">
								<input
									aria-label="Repeat count for {name}"
									type="number"
									min="1"
									step="1"
									class="{field} w-14 text-right"
									value={entry.every}
									onchange={(e) =>
										updateEntry(entry.id, { every: Math.max(1, Math.round(e.currentTarget.valueAsNumber) || 1) })}
								/>
								<select
									aria-label="Repeat unit for {name}"
									class={field}
									value={entry.unit}
									onchange={(e) => updateEntry(entry.id, { unit: e.currentTarget.value as Entry['unit'] })}
								>
									{#each UNITS as unit (unit)}
										<option value={unit}>{entry.every === 1 ? unit : `${unit}s`}</option>
									{/each}
								</select>
							</div>
						</td>
						<td class="px-1 py-1">
							<input
								aria-label="Payment date for {name}"
								type="date"
								class={field}
								value={entry.date}
								onchange={(e) => e.currentTarget.value && updateEntry(entry.id, { date: e.currentTarget.value })}
							/>
						</td>
						<td class="px-1 py-1">
							<input
								aria-label="Category for {name}"
								list="categories"
								class={field}
								value={entry.category}
								oninput={(e) => updateEntry(entry.id, { category: e.currentTarget.value })}
							/>
						</td>
						<td class="px-3 py-1 text-right {tone(entry.amount)}">
							{formatSigned(spread(entry))}
						</td>
						<td class="px-1 py-1">
							<button
								type="button"
								aria-label="Delete {name}"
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
						<td colspan="8" class="px-3 py-10 text-center text-muted">No entries yet.</td>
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

	<datalist id="categories">
		{#each $categories as category (category)}
			<option value={category}></option>
		{/each}
	</datalist>
</main>
