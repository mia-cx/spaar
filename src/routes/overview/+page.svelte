<script lang="ts">
	import { resolve } from '$app/paths';
	import { SvelteSet } from 'svelte/reactivity';
	import {
		type CategoryTotal,
		displayCurrency,
		entries,
		formatMoney,
		formatSigned,
		isDerived,
		moneySettings,
		PERIODS,
		type Period,
		spread,
		totalsByCategory
	} from '#lib/budget.js';
	import EntryDialog from '#lib/EntryDialog.svelte';
	import { defaultCurrency, isAggregate, me, memberNames, members, missingCurrencies, visibleEntries } from '#lib/household.js';
	import PeoplePicker from '#lib/PeoplePicker.svelte';
	import { formatDay, MONTH_NAMES, yearView } from '#lib/calendar.js';
	import BalanceChart from '#lib/charts/BalanceChart.svelte';
	import { seriesFor } from '#lib/charts/colors.js';
	import MonthChart from '#lib/charts/MonthChart.svelte';
	import RankedBars from '#lib/charts/RankedBars.svelte';
	import ShareBar from '#lib/charts/ShareBar.svelte';
	import WeekChart from '#lib/charts/WeekChart.svelte';
	import { type Mode, overviewHidden, viewSettings } from '#lib/view.js';
	import RateTrend from '#lib/charts/RateTrend.svelte';
	import { currencies, loadedRates, RATE_MODES, type RateMode } from '#lib/rates.js';
	import { exportWorkbook } from '#lib/workbook.js';

	/** What the overview counts: everything the member sees, minus the people they left out. */
	const shown = $derived($visibleEntries.filter((entry) => !$overviewHidden.includes(entry.owner)));
	const totals = $derived(totalsByCategory(shown));

	let exporting = $state(false);
	async function exportExcel() {
		exporting = true;
		try {
			await exportWorkbook();
		} finally {
			exporting = false;
		}
	}

	const PERIOD_LABELS: Record<Period, string> = { day: 'Day', week: 'Week', month: 'Month', quarter: 'Quarter', year: 'Year' };
	const ALL_PERIODS = Object.keys(PERIODS) as Period[];
	const MODES: { value: Mode; label: string }[] = [
		{ value: 'average', label: 'Averaged' },
		{ value: 'calendar', label: 'By date' }
	];

	/** Currencies the household's entries are in. */
	const usedCurrencies = $derived([...new Set($entries.map((entry) => entry.currency ?? $defaultCurrency))]);

	/** A year of each used currency's value in the display currency, for the trend cards. */
	const rateTrends = $derived.by(() => {
		const to = $displayCurrency;
		const perEuro = (code: string) => new Map(($loadedRates[code] ?? []).map(({ date, rate }) => [date, rate]));
		return usedCurrencies
			.filter((from) => from !== to)
			.flatMap((from) => {
				const fromRates = perEuro(from);
				const toRates = perEuro(to);
				const dates = [...(from === 'EUR' ? toRates : fromRates).keys()];
				const points = dates.flatMap((date) => {
					const fromRate = from === 'EUR' ? 1 : fromRates.get(date);
					const toRate = to === 'EUR' ? 1 : toRates.get(date);
					return fromRate && toRate ? [{ at: Date.parse(date), value: toRate / fromRate }] : [];
				});
				return points.length > 1 ? [{ from, to, points }] : [];
			});
	});

	let year = $state(new Date().getFullYear());
	/** The entry open in the edit dialog. */
	let editing = $state<string>();
	const expanded = new SvelteSet<string>();

	const settings = $derived($viewSettings);
	const periods = $derived(ALL_PERIODS.filter((period) => settings.periods.includes(period)));
	const series = $derived(seriesFor(shown));
	const view = $derived(yearView(shown, year));

	const perPeriod = (monthly: number, period: Period) => monthly * PERIODS[period];

	function togglePeriod(period: Period) {
		const chosen = settings.periods.includes(period)
			? settings.periods.filter((p) => p !== period)
			: [...settings.periods, period];
		if (chosen.length) viewSettings.set({ ...settings, periods: chosen });
	}

	function toggle(key: string) {
		if (expanded.has(key)) expanded.delete(key);
		else expanded.add(key);
	}

	const shareParts = $derived.by(() => {
		const byName = new Map<string, number>();
		for (const { name, amount } of totals.spending) {
			const folded = series.series(name);
			byName.set(folded, (byName.get(folded) ?? 0) + amount);
		}
		return series.legend
			.filter((name) => byName.has(name))
			.map((name) => ({ name, amount: byName.get(name)!, color: series.color(name) }));
	});

	const recipients = $derived.by(() => {
		const byParty = new Map<string, number>();
		for (const entry of shown) {
			if (entry.amount >= 0 || isAggregate(entry)) continue;
			const name = entry.party.trim() || entry.purpose.trim() || 'Unnamed';
			byParty.set(name, (byParty.get(name) ?? 0) - spread(entry, 'year'));
		}
		return [...byParty].map(([name, amount]) => ({ name, amount })).sort((a, b) => b.amount - a.amount).slice(0, 8);
	});

	const heaviestWeeks = $derived(
		view.weeks
			.map((week) => ({
				...week,
				payments: view.payments
					.filter(({ entry, at }) => entry.amount < 0 && !isAggregate(entry) && at >= week.start && at < week.start + 7 * 86_400_000)
					.sort((a, b) => a.entry.amount - b.entry.amount)
			}))
			.filter((week) => week.out)
			.sort((a, b) => b.out - a.out)
			.slice(0, 3)
	);

	const calendarSections = $derived(
		(['in', 'out'] as const).map((direction) => {
			const rows = [...view.grid[direction]]
				.map(([name, months]) => ({ name, months: months.map(Math.abs), total: months.reduce((sum, value) => sum + Math.abs(value), 0) }))
				.sort((a, b) => b.total - a.total);
			return { direction, label: direction === 'in' ? 'Income' : 'Spending', rows, max: Math.max(0, ...rows.flatMap((row) => row.months)) };
		})
	);

	const heat = (value: number, max: number) =>
		value && max ? `color-mix(in oklch, var(--color-series-1) ${Math.round(8 + (value / max) * 32)}%, transparent)` : undefined;

	const sections = $derived([
		{ key: 'in', label: 'Income', totals: totals.income, sum: totals.totalIn },
		{ key: 'out', label: 'Spending', totals: totals.spending, sum: totals.totalOut }
	]);

	const percent = (part: number, whole: number) => (whole ? `${Math.round((part / whole) * 100)}%` : '–');

	const chip =
		'cursor-pointer rounded-md px-3 py-1.5 text-muted select-none hover:text-ink has-checked:bg-surface has-checked:text-ink has-checked:shadow-sm has-focus-visible:ring-2 has-focus-visible:ring-accent';
	const stepper =
		'grid size-8 place-items-center rounded-md text-muted hover:bg-surface hover:text-ink focus-visible:ring-2 focus-visible:ring-accent focus-visible:outline-none';
</script>

<svelte:head>
	<title>Overview · Household budget</title>
</svelte:head>

{#snippet amountCells(monthly: number, whole: number, signed = false)}
	{#each periods as period (period)}
		<td class="px-3 py-2 text-right whitespace-nowrap">{(signed ? formatSigned : formatMoney)(perPeriod(monthly, period))}</td>
	{/each}
	{#if settings.share}
		<td class="px-3 py-2">
			{#if whole}
				<span class="flex items-center justify-end gap-2">
					<span class="h-2 w-16 overflow-hidden rounded-full bg-line">
						<span class="block h-full rounded-full bg-series-1" style:width={percent(monthly, whole)}></span>
					</span>
					<span class="w-9 text-right text-muted">{percent(monthly, whole)}</span>
				</span>
			{/if}
		</td>
	{/if}
{/snippet}

{#snippet categoryRow(total: CategoryTotal, sectionKey: string, sum: number)}
	{@const key = `${sectionKey}:${total.name}`}
	<tr class="border-t border-line">
		<th scope="row" class="px-1 py-1 text-left font-medium">
			<button
				type="button"
				aria-expanded={expanded.has(key)}
				class="flex w-full items-center gap-2 rounded-md px-2 py-1 text-left hover:bg-field focus-visible:ring-2 focus-visible:ring-accent focus-visible:outline-none"
				onclick={() => toggle(key)}
			>
				<svg viewBox="0 0 16 16" class="size-3.5 shrink-0 text-muted transition-transform {expanded.has(key) ? 'rotate-90' : ''}" aria-hidden="true">
					<path d="M6 4l4 4-4 4" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round" />
				</svg>
				{#if sectionKey === 'out'}
					<span class="size-2.5 shrink-0 rounded-sm" style:background={series.color(series.series(total.name))}></span>
				{/if}
				<span class="truncate">{total.name}</span>
				<span class="ml-auto text-xs font-normal text-muted">{total.entries.length}</span>
			</button>
		</th>
		{@render amountCells(total.amount, sum)}
	</tr>
	{#if expanded.has(key)}
		{#each total.entries as entry (entry.id)}
			{@const owner = $members.length > 1 && entry.owner !== $me ? $memberNames.get(entry.owner) : undefined}
			<tr class="text-muted">
				<td class="py-0.5 pr-1 pl-10">
					{#if isAggregate(entry)}
						<span class="block px-2 py-1"><span class="text-ink">{owner}</span> · private total</span>
					{:else if isDerived(entry)}
						<span class="block truncate px-2 py-1">
							{#if owner}{owner}:&nbsp;{/if}<span class="text-ink">{entry.purpose}</span> · calculated
						</span>
					{:else}
						<button
							type="button"
							class="group flex w-full items-center gap-2 rounded-md px-2 py-1 text-left hover:bg-field focus-visible:ring-2 focus-visible:ring-accent focus-visible:outline-none"
							onclick={() => (editing = entry.id)}
						>
							<span class="truncate">
								{#if owner}{owner}:&nbsp;{/if}<span class="text-ink">{entry.party || 'Unnamed'}</span>{#if entry.purpose}&nbsp;· {entry.purpose}{/if}
							</span>
							<svg viewBox="0 0 16 16" class="ml-auto size-3.5 shrink-0 opacity-0 group-hover:opacity-100 group-focus-visible:opacity-100" aria-hidden="true">
								<path d="M10.5 3.5l2 2L6 12H4v-2z" fill="none" stroke="currentColor" stroke-width="1.3" stroke-linejoin="round" />
							</svg>
						</button>
					{/if}
				</td>
				{@render amountCells(Math.abs(spread(entry)), sum)}
			</tr>
		{/each}
	{/if}
{/snippet}

<EntryDialog bind:id={editing} />

<main class="flex flex-col gap-10">
	<h1 class="sr-only">Overview</h1>

	{#if !$visibleEntries.length}
		<p class="rounded-xl border border-line bg-surface px-6 py-16 text-center text-muted">
			No entries yet. <a href={resolve('/')} class="text-accent underline underline-offset-2">Add your first entry</a>
		</p>
	{:else}
		<div class="-mb-6 flex flex-wrap items-center justify-end gap-2 text-sm">
			{#if $members.length > 1}
				<PeoplePicker />
			{/if}
			<label class="flex items-center gap-2 text-muted">
				Show in
				<select
					class="rounded-md bg-field px-2 py-1.5 font-mono text-ink outline-none focus-visible:ring-2 focus-visible:ring-accent"
					value={$moneySettings.display}
					onchange={(e) => moneySettings.set({ ...$moneySettings, display: e.currentTarget.value })}
				>
					{#each Object.keys($currencies).sort() as code (code)}
						<option value={code}>{code}</option>
					{/each}
				</select>
			</label>
			{#if usedCurrencies.length > 1 || $displayCurrency !== usedCurrencies[0]}
				<label class="flex items-center gap-2 text-muted">
					at
					<select
						class="rounded-md bg-field px-2 py-1.5 text-ink outline-none focus-visible:ring-2 focus-visible:ring-accent"
						value={$moneySettings.rates}
						onchange={(e) => moneySettings.set({ ...$moneySettings, rates: e.currentTarget.value as RateMode })}
					>
						{#each Object.entries(RATE_MODES) as [value, label] (value)}
							<option {value}>{label}</option>
						{/each}
					</select>
				</label>
			{/if}
			<button
				type="button"
				class="rounded-md bg-field px-3 py-1.5 text-ink hover:bg-line focus-visible:ring-2 focus-visible:ring-accent focus-visible:outline-none disabled:opacity-60"
				disabled={exporting}
				onclick={exportExcel}
			>
				{exporting ? 'Exporting…' : 'Export to Excel'}
			</button>
		</div>

		<!-- Amounts format in the display currency outside Svelte's tracking, so a currency change redraws everything below. -->
		{#key $displayCurrency}
		{#if $missingCurrencies.length}
			<p role="status" class="rounded-xl border border-line bg-surface px-4 py-3 text-sm">
				No exchange rate for {$missingCurrencies.join(', ')} yet, so those entries are left out. Rates load when you’re online.
			</p>
		{/if}

		<section aria-label="Totals" class="grid grid-cols-3 gap-4 sm:gap-8">
			{#each [['In', totals.totalIn], ['Out', totals.totalOut], ['Left', totals.totalIn - totals.totalOut]] as const as [label, monthly] (label)}
				<div class="flex flex-col gap-1">
					<span class="text-sm text-muted">{label} per {periods[0]}</span>
					<span class="text-lg font-semibold tracking-tight sm:text-4xl">{formatMoney(perPeriod(monthly, periods[0]))}</span>
					{#each periods.slice(1) as period (period)}
						<span class="text-xs text-muted sm:text-sm">{formatMoney(perPeriod(monthly, period))} per {period}</span>
					{/each}
				</div>
			{/each}
		</section>

		{#if shareParts.length}
			<ShareBar parts={shareParts} label="Spending by category" />
		{/if}

		<section aria-label="By category" class="flex flex-col gap-3">
			<div class="flex flex-wrap items-center gap-3 text-sm">
				<fieldset class="flex gap-1 rounded-lg bg-field p-1">
					<legend class="sr-only">View</legend>
					{#each MODES as { value, label } (value)}
						<label class={chip}>
							<input
								type="radio"
								name="mode"
								class="sr-only"
								{value}
								checked={settings.mode === value}
								onchange={() => viewSettings.set({ ...settings, mode: value })}
							/>
							{label}
						</label>
					{/each}
				</fieldset>

				{#if settings.mode === 'average'}
					<fieldset class="flex flex-wrap gap-1 rounded-lg bg-field p-1">
						<legend class="sr-only">Per</legend>
						{#each ALL_PERIODS as period (period)}
							<label class={chip}>
								<input type="checkbox" class="sr-only" checked={settings.periods.includes(period)} onchange={() => togglePeriod(period)} />
								{PERIOD_LABELS[period]}
							</label>
						{/each}
					</fieldset>
					<div class="flex rounded-lg bg-field p-1">
						<label class={chip}>
							<input
								type="checkbox"
								class="sr-only"
								checked={settings.share}
								onchange={() => viewSettings.set({ ...settings, share: !settings.share })}
							/>
							Share
						</label>
					</div>
				{/if}

				<div class="ml-auto flex items-center gap-1 rounded-lg bg-field p-1">
					<button type="button" aria-label="Previous year" class={stepper} onclick={() => year--}>
						<svg viewBox="0 0 16 16" class="size-4" aria-hidden="true"><path d="M10 4L6 8l4 4" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round" /></svg>
					</button>
					<span class="tabular w-12 text-center font-medium" aria-live="polite">{year}</span>
					<button type="button" aria-label="Next year" class={stepper} onclick={() => year++}>
						<svg viewBox="0 0 16 16" class="size-4" aria-hidden="true"><path d="M6 4l4 4-4 4" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round" /></svg>
					</button>
				</div>
			</div>

			<div class="relative overflow-x-auto rounded-xl border border-line bg-surface">
				{#if settings.mode === 'average'}
					<table class="tabular w-full text-sm">
						<thead class="text-muted">
							<tr>
								<th class="min-w-48 px-3 py-2 text-left font-medium">Category</th>
								{#each periods as period (period)}
									<th class="w-32 px-3 py-2 text-right font-medium">Per {period}</th>
								{/each}
								{#if settings.share}<th class="w-32 px-3 py-2 text-right font-medium">Share</th>{/if}
							</tr>
						</thead>
						{#each sections as section (section.key)}
							{#if section.totals.length}
								<tbody>
									<tr class="border-t border-line bg-field/60">
										<th scope="rowgroup" class="px-3 py-2 text-left font-semibold">{section.label}</th>
										{@render amountCells(section.sum, 0)}
									</tr>
									{#each section.totals as total (total.name)}
										{@render categoryRow(total, section.key, section.sum)}
									{/each}
								</tbody>
							{/if}
						{/each}
						<tfoot class="border-t-2 border-line font-semibold">
							<tr>
								<th scope="row" class="px-3 py-2.5 text-left">Left</th>
								{@render amountCells(totals.totalIn - totals.totalOut, 0, true)}
							</tr>
						</tfoot>
					</table>
				{:else}
					<table class="tabular w-full min-w-[64rem] text-sm">
						<thead class="text-muted">
							<tr>
								<th class="min-w-40 px-3 py-2 text-left font-medium">Category</th>
								{#each MONTH_NAMES as name (name)}
									<th class="px-2 py-2 text-right font-medium">{name}</th>
								{/each}
								<th class="px-3 py-2 text-right font-medium">{year}</th>
							</tr>
						</thead>
						{#each calendarSections as section (section.direction)}
							{#if section.rows.length}
								<tbody>
									<tr class="border-t border-line bg-field/60">
										<th scope="rowgroup" colspan="14" class="px-3 py-2 text-left font-semibold">{section.label}</th>
									</tr>
									{#each section.rows as row (row.name)}
										<tr class="border-t border-line">
											<th scope="row" class="px-3 py-1.5 text-left font-medium">
												<span class="flex items-center gap-2">
													{#if section.direction === 'out'}
														<span class="size-2.5 shrink-0 rounded-sm" style:background={series.color(series.series(row.name))}></span>
													{/if}
													<span class="truncate">{row.name}</span>
												</span>
											</th>
											{#each row.months as value, month (month)}
												<td class="px-2 py-1.5 text-right" style:background={heat(value, section.max)}>
													{value ? Math.round(value).toLocaleString() : ''}
												</td>
											{/each}
											<td class="px-3 py-1.5 text-right font-medium">{formatMoney(row.total)}</td>
										</tr>
									{/each}
								</tbody>
							{/if}
						{/each}
						<tfoot class="border-t-2 border-line">
							{#each [['In', (m: (typeof view.months)[number]) => m.in], ['Out', (m: (typeof view.months)[number]) => m.out], ['Left', (m: (typeof view.months)[number]) => m.in - m.out]] as const as [label, pick] (label)}
								<tr class={label === 'Left' ? 'font-semibold' : 'text-muted'}>
									<th scope="row" class="px-3 py-1.5 text-left">{label}</th>
									{#each view.months as month, index (index)}
										<td class="px-2 py-1.5 text-right">{Math.round(pick(month)).toLocaleString()}</td>
									{/each}
									<td class="px-3 py-1.5 text-right">{formatMoney(view.months.reduce((sum, month) => sum + pick(month), 0))}</td>
								</tr>
							{/each}
						</tfoot>
					</table>
				{/if}
			</div>
		</section>

		<section class="flex flex-col gap-4 rounded-xl border border-line bg-surface p-5">
			<h2 class="font-semibold">Spending by month, {year}</h2>
			<MonthChart {view} {series} />
		</section>

		<section class="grid gap-6 rounded-xl border border-line bg-surface p-5 lg:grid-cols-[1fr_16rem]">
			<div class="flex min-w-0 flex-col gap-4">
				<h2 class="font-semibold">Spending by week, {year}</h2>
				<WeekChart {view} />
			</div>
			<div class="flex flex-col gap-3">
				<h3 class="text-sm font-semibold">Heaviest weeks</h3>
				<ol class="flex flex-col gap-3 text-sm">
					{#each heaviestWeeks as week (week.start)}
						<li class="flex flex-col gap-0.5">
							<span class="flex justify-between gap-3"><span>Week of {formatDay(week.start)}</span><span class="tabular font-medium">{formatMoney(week.out)}</span></span>
							<span class="truncate text-xs text-muted">{week.payments.slice(0, 3).map(({ entry }) => entry.party || entry.purpose || 'Unnamed').join(', ')}</span>
						</li>
					{:else}
						<li class="text-muted">No spending in {year}.</li>
					{/each}
				</ol>
			</div>
		</section>

		<div class="grid gap-6 lg:grid-cols-2">
			<section class="flex min-w-0 flex-col gap-4 rounded-xl border border-line bg-surface p-5">
				<h2 class="font-semibold">Balance from 1 January {year}</h2>
				<BalanceChart {view} />
			</section>
			<section class="flex min-w-0 flex-col gap-4 rounded-xl border border-line bg-surface p-5">
				<h2 class="font-semibold">Biggest recipients per year</h2>
				<RankedBars rows={recipients} label="Biggest recipients per year" />
			</section>
		</div>

		{#if rateTrends.length}
			<section class="flex flex-col gap-4 rounded-xl border border-line bg-surface p-5">
				<h2 class="font-semibold">Exchange rates</h2>
				<div class="grid gap-6 sm:grid-cols-2 lg:grid-cols-3">
					{#each rateTrends as trend (trend.from)}
						<RateTrend {...trend} />
					{/each}
				</div>
			</section>
		{/if}
		{/key}
	{/if}
</main>
