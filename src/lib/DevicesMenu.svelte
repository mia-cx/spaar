<!--
	Pairs this device with the household's other devices: the first device creates the household
	key and shows it as a QR code and link; another device opens the link (or scans the code) and
	joins. Lists the devices connected right now.
-->
<script lang="ts">
	import { renderSVG } from 'uqr';
	import { householdKey, newHouseholdKey, pairLink } from './pairing';
	import { peers } from './peer';

	const link = $derived($householdKey ? pairLink($householdKey, location.origin) : '');
	let copied = $state(false);

	async function copy() {
		await navigator.clipboard.writeText(link);
		copied = true;
		setTimeout(() => (copied = false), 2000);
	}

	const quiet =
		'rounded-md px-3 py-1.5 text-muted hover:bg-field hover:text-ink focus-visible:ring-2 focus-visible:ring-accent focus-visible:outline-none';
</script>

<button
	type="button"
	popovertarget="devices"
	style="anchor-name: --devices"
	class="flex items-center gap-2 rounded-lg bg-field px-3 py-2 text-sm font-medium focus-visible:ring-2 focus-visible:ring-accent focus-visible:outline-none"
>
	<svg viewBox="0 0 16 16" class="size-4 text-muted" aria-hidden="true">
		<rect x="1.5" y="3" width="9" height="7" rx="1" fill="none" stroke="currentColor" stroke-width="1.3" />
		<path d="M4 12.5h4" stroke="currentColor" stroke-width="1.3" stroke-linecap="round" />
		<rect x="11" y="6" width="3.5" height="7" rx="0.8" fill="none" stroke="currentColor" stroke-width="1.3" />
	</svg>
	Devices
	{#if $peers.length}
		<span class="rounded-full bg-accent px-1.5 text-xs text-page tabular" aria-label="{$peers.length} connected">{$peers.length}</span>
	{/if}
</button>

<div
	id="devices"
	popover
	style="position-anchor: --devices; inset: auto; top: anchor(bottom); right: anchor(right)"
	class="mt-2 w-72 rounded-xl border border-line bg-surface p-3 text-sm text-ink shadow-xl"
>
	{#if !$householdKey}
		<p class="px-1 pb-3 text-muted">Sync this budget with your other devices.</p>
		<button
			type="button"
			class="rounded-md bg-ink px-3 py-1.5 font-medium text-page hover:opacity-90 focus-visible:ring-2 focus-visible:ring-accent focus-visible:ring-offset-2 focus-visible:ring-offset-surface focus-visible:outline-none"
			onclick={() => householdKey.set(newHouseholdKey())}
		>
			Pair a device
		</button>
	{:else}
		<p class="px-1 pb-3 text-muted">Scan this code with the other device's camera, or open the link on it.</p>
		<!-- Dark on light in both themes: scanners read that most reliably. -->
		<div class="mx-auto w-48 rounded-lg bg-white p-2">
			{@html renderSVG(link, { border: 1 })}
		</div>
		<div class="mt-3 flex gap-2">
			<input readonly value={link} aria-label="Pair link" class="min-w-0 flex-1 rounded-md bg-field px-2 py-1.5 text-xs text-muted" />
			<button type="button" class={quiet} onclick={copy}>{copied ? 'Copied' : 'Copy'}</button>
		</div>

		<p class="mt-4 px-1 pb-1 text-xs text-muted">Connected now</p>
		{#if $peers.length}
			<ul class="flex flex-col gap-2 px-1">
				{#each $peers as peer (peer.id)}
					<li>
						<span class="flex items-center gap-2">
							<span class="size-2 rounded-full bg-income" aria-hidden="true"></span>
							{peer.label}
						</span>
						<span class="mt-1 block text-lg tracking-widest" role="img" aria-label={peer.emoji.map(([, name]) => name).join(', ')}>
							{peer.emoji.map(([symbol]) => symbol).join(' ')}
						</span>
					</li>
				{/each}
			</ul>
			<p class="mt-2 px-1 text-xs text-muted">If you see the same emoji on the other device, no one else can read what your devices sync.</p>
		{:else}
			<p class="px-1 text-muted">No other devices</p>
		{/if}
	{/if}
</div>
