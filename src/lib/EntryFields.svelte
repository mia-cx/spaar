<!--
	One input per entry field, shared by the entries table and the overview's edit dialog.
	Every change saves immediately. Category inputs suggest from a <datalist id="categories">.
-->
<script module lang="ts">
	import { type Entry, UNITS, updateEntry, VISIBILITIES, type Visibility } from './budget';

	export { amount, category, date, frequency, party, purpose, visibility };

	const nameOf = (entry: Entry) => entry.party || entry.purpose || 'this entry';
	const tone = (value: number) => (value > 0 ? 'text-income' : value < 0 ? 'text-spend' : '');
	const chip =
		'shrink-0 rounded px-1.5 py-0.5 text-xs text-muted hover:bg-field hover:text-ink focus-visible:ring-2 focus-visible:ring-accent focus-visible:outline-none';
</script>

{#snippet party(entry: Entry, field: string)}
	<input
		aria-label="To or from"
		class={field}
		value={entry.party}
		oninput={(e) => updateEntry(entry.id, { party: e.currentTarget.value })}
	/>
{/snippet}

{#snippet purpose(entry: Entry, field: string)}
	<input
		aria-label="Purpose"
		class={field}
		value={entry.purpose}
		oninput={(e) => updateEntry(entry.id, { purpose: e.currentTarget.value })}
	/>
{/snippet}

<!-- The amount, with a Gross switch on income and a confirm button while the amount is an estimate. -->
{#snippet amount(entry: Entry, field: string)}
	<span class="flex items-center gap-1">
		{#if entry.estimate}
			<button
				type="button"
				title="Estimated amount. Select to keep it."
				aria-label="Keep estimated amount for {nameOf(entry)}"
				class={chip}
				onclick={() => updateEntry(entry.id, { estimate: false })}
			>
				≈
			</button>
		{/if}
		<input
			aria-label="Amount for {nameOf(entry)}{entry.estimate ? ', estimated' : ''}"
			type="number"
			step="0.01"
			inputmode="decimal"
			placeholder="-0.00"
			class="{field} min-w-0 text-right {tone(entry.amount)} {entry.estimate ? 'italic' : ''}"
			value={entry.amount || ''}
			onchange={(e) => updateEntry(entry.id, { amount: e.currentTarget.valueAsNumber || 0, estimate: false })}
		/>
		{#if entry.amount > 0}
			<button
				type="button"
				aria-pressed={Boolean(entry.gross)}
				title="Gross salary: the budget uses the calculated net amount"
				class="{chip} aria-pressed:bg-accent aria-pressed:text-page"
				onclick={() => updateEntry(entry.id, { gross: !entry.gross })}
			>
				Gross
			</button>
		{/if}
	</span>
{/snippet}

{#snippet frequency(entry: Entry, field: string)}
	<span class="flex">
		<input
			aria-label="Repeat count for {nameOf(entry)}"
			type="number"
			min="1"
			step="1"
			class="{field.replace('w-full', 'w-14')} shrink-0 text-right"
			value={entry.every}
			onchange={(e) => updateEntry(entry.id, { every: Math.max(1, Math.round(e.currentTarget.valueAsNumber) || 1) })}
		/>
		<select
			aria-label="Repeat unit for {nameOf(entry)}"
			class="{field} min-w-0"
			value={entry.unit}
			onchange={(e) => updateEntry(entry.id, { unit: e.currentTarget.value as Entry['unit'] })}
		>
			{#each UNITS as unit (unit)}
				<option value={unit}>{entry.every === 1 ? unit : `${unit}s`}</option>
			{/each}
		</select>
	</span>
{/snippet}

{#snippet date(entry: Entry, field: string)}
	<input
		aria-label="Payment date for {nameOf(entry)}"
		type="date"
		class={field}
		value={entry.date}
		onchange={(e) => e.currentTarget.value && updateEntry(entry.id, { date: e.currentTarget.value })}
	/>
{/snippet}

{#snippet category(entry: Entry, field: string)}
	<input
		aria-label="Category for {nameOf(entry)}"
		list="categories"
		class={field}
		value={entry.category}
		oninput={(e) => updateEntry(entry.id, { category: e.currentTarget.value })}
	/>
{/snippet}

{#snippet visibility(entry: Entry, field: string, disabled = false)}
	<select
		aria-label="What others see of {nameOf(entry)}"
		class={field}
		{disabled}
		value={entry.visibility}
		onchange={(e) => updateEntry(entry.id, { visibility: e.currentTarget.value as Visibility })}
	>
		{#each Object.entries(VISIBILITIES) as [value, label] (value)}
			<option {value}>{label}</option>
		{/each}
	</select>
{/snippet}
