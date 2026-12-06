<!--
	One input per entry field, shared by the entries table and the overview's edit dialog.
	Every change saves immediately. Category and account fields suggest the ones already in use.
-->
<script module lang="ts">
	import { SvelteMap } from 'svelte/reactivity';
	import { wheelDigits } from './wheelDigits';
	import Combobox from './Combobox.svelte';
	import { accounts, categories, defaultCurrency } from './household';
	import { currencies } from './rates';
	import { type Entry, TAX_KINDS, type TaxKind, UNITS, updateEntry, VISIBILITIES, type Visibility } from './budget';

	export { account, amount, category, date, frequency, party, purpose, taxation, visibility };

	const nameOf = (entry: Entry) => entry.party || entry.purpose || 'this entry';

	/** The household default currency and the currencies with exchange rates, mirrored into reactive state for the snippets. */
	const money = $state({ fallback: defaultCurrency.get(), codes: Object.keys(currencies.get()) });
	defaultCurrency.subscribe((code) => (money.fallback = code));
	currencies.subscribe((list) => (money.codes = Object.keys(list)));

	/** Categories and accounts in use, mirrored into reactive state for the snippets. */
	const suggestions = $state<{ categories: readonly string[]; accounts: readonly string[] }>({ categories: categories.get(), accounts: accounts.get() });
	categories.subscribe((list) => (suggestions.categories = list));
	accounts.subscribe((list) => (suggestions.accounts = list));

	/** Every currency with exchange rates, plus `current` even before the list has loaded. */
	const currencyCodes = (current: string) => [...new Set([current, ...money.codes])].sort();

	/** A number field as wide as its digits, so the sign beside it stays next to the number. */
	const hugging = (field: string) => `${field.replace('w-full', '')} [field-sizing:content] min-w-[6ch] max-w-full`;

	/** The sign picked for an entry whose amount is still empty, by id. Money out until switched. */
	const pendingSign = new SvelteMap<string, 1 | -1>();
	const signOf = (entry: Entry): 1 | -1 => (entry.amount ? (entry.amount > 0 ? 1 : -1) : (pendingSign.get(entry.id) ?? -1));
	function setSign(entry: Entry, sign: 1 | -1) {
		if (entry.amount) updateEntry(entry.id, { amount: sign * Math.abs(entry.amount) });
		else pendingSign.set(entry.id, sign);
	}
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

<!--
	The amount as a sign switch plus its size: click the sign, or type - or + in the field, to flip
	between money out (red) and money in (green). Shows a confirm button while the amount is an estimate.
-->
{#snippet amount(entry: Entry, field: string)}
	{@const sign = signOf(entry)}
	{@const tone = sign > 0 ? 'text-income' : 'text-spend'}
	{@const currency = entry.currency ?? money.fallback}
	<span class="flex items-center gap-0.5">
		<button
			type="button"
			aria-label="{sign > 0 ? 'Money in' : 'Money out'}. Switch {nameOf(entry)} to money {sign > 0 ? 'out' : 'in'}"
			class="grid size-7 shrink-0 place-items-center rounded-md font-mono text-base {tone} hover:bg-field focus-visible:ring-2 focus-visible:ring-accent focus-visible:outline-none"
			onclick={() => setSign(entry, sign > 0 ? -1 : 1)}
		>
			{sign > 0 ? '+' : '−'}
		</button>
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
		<span class="ml-auto"></span>
		<input
			aria-label="Amount for {nameOf(entry)}{entry.estimate ? ', estimated' : ''}"
			type="number"
			{@attach wheelDigits}
			min="0"
			step="0.01"
			inputmode="decimal"
			placeholder="0.00"
			class="{hugging(field)} text-right font-mono {tone} {entry.estimate ? 'italic' : ''}"
			value={entry.amount ? Math.abs(entry.amount).toFixed(2) : ''}
			onkeydown={(e) => {
				if (e.key !== '-' && e.key !== '+') return;
				e.preventDefault();
				setSign(entry, e.key === '+' ? 1 : -1);
			}}
			onchange={(e) => updateEntry(entry.id, { amount: sign * Math.abs(e.currentTarget.valueAsNumber || 0), estimate: false })}
		/>
		<select
			aria-label="Currency of {nameOf(entry)}"
			class="w-auto shrink-0 appearance-none rounded-md bg-transparent px-1 py-1.5 font-mono text-xs text-muted outline-none hover:bg-field hover:text-ink focus-visible:ring-2 focus-visible:ring-accent"
			value={currency}
			onchange={(e) => updateEntry(entry.id, { currency: e.currentTarget.value === money.fallback ? undefined : e.currentTarget.value })}
		>
			{#each currencyCodes(currency) as code (code)}
				<option value={code}>{code}</option>
			{/each}
		</select>
	</span>
{/snippet}

<!-- How income is taxed; expenses have nothing to choose. -->
{#snippet taxation(entry: Entry, field: string)}
	{#if entry.amount > 0}
		<select
			aria-label="How {nameOf(entry)} is taxed"
			class={field}
			value={entry.tax ?? 'net'}
			onchange={(e) => updateEntry(entry.id, { tax: e.currentTarget.value as TaxKind })}
		>
			{#each Object.entries(TAX_KINDS) as [value, label] (value)}
				<option {value}>{label}</option>
			{/each}
		</select>
	{/if}
{/snippet}

{#snippet frequency(entry: Entry, field: string)}
	<span class="flex">
		<input
			aria-label="Repeat count for {nameOf(entry)}"
			type="number"
			{@attach wheelDigits}
			min="1"
			step="1"
			class="{field.replace('w-full', 'w-14')} shrink-0 text-right font-mono"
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

{#snippet account(entry: Entry, field: string)}
	<Combobox
		label="Account for {nameOf(entry)}"
		placeholder="Account"
		class={field}
		value={entry.account ?? ''}
		options={suggestions.accounts}
		onvalue={(account) => updateEntry(entry.id, { account: account || undefined })}
	/>
{/snippet}

{#snippet category(entry: Entry, field: string)}
	<Combobox
		label="Category for {nameOf(entry)}"
		class={field}
		value={entry.category}
		options={suggestions.categories}
		onvalue={(category) => updateEntry(entry.id, { category })}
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
