<!--
	Where a pair link lands: takes the household key from the fragment, joins the household, and
	shows the devices this one connects to. The key leaves the address bar right away.
-->
<script lang="ts">
	import { resolve } from '$app/paths';
	import { goto } from '$app/navigation';
	import { householdKey, isHouseholdKey } from '#lib/pairing.js';
	import { peers } from '#lib/peer.js';
	import { joinAsNew } from '#lib/replica.js';

	const key = location.hash.slice(1);
	const valid = isHouseholdKey(key);
	if (valid && key !== householdKey.get()) {
		joinAsNew();
		householdKey.set(key);
	}
	// Off the address bar, so the key isn't left in history or shown over someone's shoulder.
	$effect(() => {
		void goto(location.pathname, { replace: true, shallow: true });
	});
</script>

<svelte:head>
	<title>Pair · Spaar</title>
</svelte:head>

<main class="mx-auto mt-8 flex w-full max-w-sm flex-col gap-3">
	{#if !valid}
		<h1 class="text-lg font-semibold">This link doesn't work</h1>
		<p class="text-muted">Open Devices on your other device and scan its code again.</p>
	{:else if $peers.length}
		<h1 class="text-lg font-semibold">Paired</h1>
		<p class="text-muted">Connected to {new Intl.ListFormat('en').format($peers.map((peer) => peer.label))}.</p>
		{#each $peers as peer (peer.id)}
			<p class="text-2xl tracking-widest" role="img" aria-label="{peer.label}: {peer.emoji.map(([, name]) => name).join(', ')}">
				{peer.emoji.map(([symbol]) => symbol).join(' ')}
			</p>
		{/each}
		<p class="text-muted">If you see the same emoji on the other device, no one else can read what your devices sync.</p>
	{:else}
		<h1 class="text-lg font-semibold">Pairing…</h1>
		<p class="text-muted">Looking for your other device. Keep the app open on it.</p>
	{/if}
	<a
		href={resolve('/')}
		class="self-start rounded-md bg-ink px-3 py-1.5 text-sm font-medium text-page hover:opacity-90 focus-visible:ring-2 focus-visible:ring-accent focus-visible:ring-offset-2 focus-visible:outline-none"
	>
		Done
	</a>
</main>
