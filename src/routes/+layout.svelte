<script lang="ts">
	import './layout.css';
	import { page } from '$app/state';
	import { resolve } from '$app/paths';
	import favicon from '#lib/assets/favicon.svg';
	import { exposeBudgetTools } from '#lib/webmcp.js';
	import type { LayoutProps } from './$types';

	let { children }: LayoutProps = $props();

	$effect(exposeBudgetTools);

	const links = [
		{ href: resolve('/'), label: 'Entries' },
		{ href: resolve('/overview'), label: 'Overview' }
	];
</script>

<svelte:head>
	<link rel="icon" href={favicon} />
</svelte:head>

<div class="mx-auto flex max-w-6xl flex-col gap-8 px-4 py-8 sm:px-8">
	<header class="flex items-center justify-between gap-4">
		<span class="text-lg font-semibold tracking-tight">Budget</span>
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
	</header>

	{@render children()}
</div>
