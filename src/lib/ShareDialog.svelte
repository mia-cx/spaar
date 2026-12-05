<!--
	Shares an expense the current member is charged with other household members: each pays a
	percentage of every payment or a fixed amount per payment back to them. Changes apply as typed.
-->
<script lang="ts">
	import { entries, formatMoney, type Share, sharesOf, updateEntry } from './budget';
	import { defaultCurrency, members } from './household';
	import { wheelDigits } from './wheelDigits';

	let { id, onclose }: { id: string; onclose: () => void } = $props();

	let dialog = $state<HTMLDialogElement>();
	$effect(() => dialog?.showModal());

	const entry = $derived($entries.find((candidate) => candidate.id === id));
	const currency = $derived(entry?.currency ?? $defaultCurrency);
	const others = $derived($members.filter((member) => !member.business && member.id !== entry?.owner));
	const shared = $derived(entry ? sharesOf(entry).reduce((sum, [, amount]) => sum + amount, 0) : 0);
	const rest = $derived(entry ? Math.abs(entry.amount) - shared : 0);
	const ownerName = $derived($members.find((member) => member.id === entry?.owner)?.name || 'The owner');

	function setShare(member: string, share: Share | undefined) {
		if (!entry) return;
		const { [member]: _, ...kept } = entry.shares ?? {};
		const shares = share ? { ...kept, [member]: share } : kept;
		updateEntry(entry.id, { shares: Object.keys(shares).length ? shares : undefined });
	}

	const field =
		'rounded-md bg-field px-2 py-1.5 outline-none focus-visible:ring-2 focus-visible:ring-accent';
</script>

<dialog
	bind:this={dialog}
	{onclose}
	aria-labelledby="share-title"
	class="m-auto w-[min(26rem,calc(100vw-2rem))] rounded-xl border border-line bg-surface p-5 text-sm text-ink shadow-xl backdrop:bg-black/40"
>
	{#if entry}
		<form method="dialog" class="flex flex-col gap-4">
			<div class="flex flex-col gap-1">
				<h2 id="share-title" class="font-medium">Share {entry.purpose || entry.party || 'this expense'}</h2>
				<p class="text-muted">{ownerName} pays {formatMoney(Math.abs(entry.amount), currency)} each time. Who pays a part back?</p>
			</div>

			<ul class="flex flex-col gap-2">
				{#each others as member (member.id)}
					{@const share = entry.shares?.[member.id]}
					<li class="flex items-center gap-2">
						<span class="mr-auto truncate">{member.name || 'Unnamed'}</span>
						<input
							type="number"
							{@attach wheelDigits}
							min="0"
							step="0.01"
							inputmode="decimal"
							placeholder="0"
							aria-label="{member.name}'s share"
							class="{field} w-24 text-right font-mono"
							value={share?.value ?? ''}
							onchange={(e) => {
								const value = Math.abs(e.currentTarget.valueAsNumber);
								setShare(member.id, value ? { value, unit: share?.unit ?? 'percent' } : undefined);
							}}
						/>
						<select
							aria-label="{member.name}'s share is a"
							class="{field} w-20"
							value={share?.unit ?? 'percent'}
							onchange={(e) => share && setShare(member.id, { ...share, unit: e.currentTarget.value as Share['unit'] })}
						>
							<option value="percent">%</option>
							<option value="amount">{currency}</option>
						</select>
					</li>
				{:else}
					<li class="text-muted">Add another person to the household to share with them.</li>
				{/each}
			</ul>

			<p class="flex justify-between gap-3 border-t border-line pt-3">
				<span class="text-muted">{ownerName}'s part</span>
				<span class="tabular font-medium {rest < 0 ? 'text-spend' : ''}">{formatMoney(rest, currency)}</span>
			</p>

			<button
				class="self-end rounded-md bg-ink px-4 py-2 font-medium text-page hover:opacity-90 focus-visible:ring-2 focus-visible:ring-accent focus-visible:ring-offset-2 focus-visible:ring-offset-surface focus-visible:outline-none"
			>
				Done
			</button>
		</form>
	{/if}
</dialog>
