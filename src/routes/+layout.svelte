<script lang="ts">
	import './layout.css';
	import { page } from '$app/state';
	import { resolve } from '$app/paths';
	import favicon from '#lib/assets/favicon.svg';
	import { entries, moneySettings } from '#lib/budget.js';
	import { accounts, categories, defaultCurrency, ensureHousehold, locked, me } from '#lib/household.js';
	import { ensureRates } from '#lib/rates.js';
	import DevicesMenu from '#lib/DevicesMenu.svelte';
	import EnvironmentSwitch from '#lib/EnvironmentSwitch.svelte';
	import MemberMenu from '#lib/MemberMenu.svelte';
	import { householdKey } from '#lib/pairing.js';
	import { join } from '#lib/peer.js';
	import PinForm from '#lib/PinForm.svelte';
	import { recordEdits } from '#lib/replica.js';
	import { exposeBudgetTools } from '#lib/webmcp.js';
	import type { LayoutProps } from './$types';

	let { children }: LayoutProps = $props();

	ensureHousehold();
	$effect(recordEdits);
	// Connected to the household's other devices whenever this one is paired.
	$effect(() => ($householdKey ? join($householdKey) : undefined));
	$effect(exposeBudgetTools);
	// Exchange rates for every currency in use, the default and the display currency; refreshed daily.
	$effect(() => {
		ensureRates([...$entries.map((entry) => entry.currency ?? $defaultCurrency), $defaultCurrency, $moneySettings.display]);
	});

	const links = [
		{ href: resolve('/'), label: 'Entries' },
		{ href: resolve('/overview'), label: 'Overview' }
	];
</script>

<svelte:head>
	<link rel="icon" href={favicon} />
</svelte:head>

<!-- The entries table uses the full window width; other pages keep a reading width. -->
<div class="mx-auto flex flex-col gap-8 px-4 py-8 sm:px-8 {page.url.pathname === resolve('/') ? '' : 'max-w-6xl'}">
	<header class="flex flex-wrap items-center gap-3">
		<span class="mr-auto text-lg font-semibold tracking-tight">Spaar</span>
		{#if !$locked}
			<EnvironmentSwitch />
			<nav class="flex gap-1 rounded-lg bg-field p-1 text-sm">
				{#each links as { href, label } (href)}
					<a
						{href}
						aria-current={page.url.pathname === href ? 'page' : undefined}
						class="rounded-md px-3 py-1.5 text-muted hover:text-ink focus-visible:ring-2 focus-visible:ring-accent focus-visible:outline-none aria-[current=page]:bg-surface aria-[current=page]:text-ink aria-[current=page]:shadow-sm"
					>
						{label}
					</a>
				{/each}
			</nav>
			<DevicesMenu />
		{/if}
		<MemberMenu />
	</header>

	{#if $locked}
		<main class="mx-auto mt-16 w-full max-w-xs rounded-xl border border-line bg-surface p-5">
			{#key $me}
				<PinForm task={{ kind: 'open', memberId: $me }} ondone={() => {}} />
			{/key}
		</main>
	{:else}
		{@render children()}
	{/if}
</div>

<datalist id="categories">
	{#each $categories as category (category)}
		<option value={category}></option>
	{/each}
</datalist>

<datalist id="accounts">
	{#each $accounts as account (account)}
		<option value={account}></option>
	{/each}
</datalist>
