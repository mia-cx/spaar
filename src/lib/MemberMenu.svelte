<!-- Switches who is using the app, manages their name and PIN, and adds household members. -->
<script lang="ts">
	import { tick } from 'svelte';
	import {
		addMember,
		budgetEntries,
		defaultCurrency,
		householdSettings,
		lock,
		locked,
		me,
		type Member,
		members,
		myEntries,
		removeMember,
		renameMember,
		setBusiness,
		setElsewhere,
		setPartner,
		switchMember
	} from './household';
	import { backupFileName, backupOf, download, isEncrypted, readBackup, restore } from './backup';
	import PinForm, { importedMessage, type PinTask } from './PinForm.svelte';
	import { currencies } from './rates';
	import { formatMoney } from './budget';
	import { isBenefit } from './nl/benefits';

	let menu = $state<HTMLElement>();
	let dialog = $state<HTMLDialogElement>();
	let nameInput = $state<HTMLInputElement>();
	let task = $state<PinTask>();

	const current = $derived($members.find((member) => member.id === $me));
	const benefits = $derived($budgetEntries.filter(isBenefit));

	/** Opens the PIN dialog once its form exists, so showModal focuses the form's autofocus field. */
	async function ask(next: PinTask) {
		menu?.hidePopover();
		task = next;
		await tick();
		dialog?.showModal();
	}

	function choose(member: Member) {
		if (member.id === $me && !$locked) return;
		if (member.pin) return ask({ kind: 'open', memberId: member.id });
		switchMember(member.id);
		menu?.hidePopover();
	}

	let fileInput = $state<HTMLInputElement>();
	/** Feedback after an import; clears itself. */
	let notice = $state<string>();
	$effect(() => {
		if (!notice) return;
		const timer = setTimeout(() => (notice = undefined), 6000);
		return () => clearTimeout(timer);
	});

	function exportPlain() {
		if (!current) return;
		download(backupFileName(current.name), backupOf(current.id, current.name, $defaultCurrency));
		menu?.hidePopover();
	}

	/** Reads a chosen backup: plain files import at once, encrypted ones ask for their PIN. */
	async function importFile(event: Event & { currentTarget: HTMLInputElement }) {
		const file = event.currentTarget.files?.[0];
		event.currentTarget.value = '';
		if (!file) return;
		const backup = readBackup(await file.text());
		menu?.hidePopover();
		if (typeof backup === 'string') notice = backup;
		else if (isEncrypted(backup)) ask({ kind: 'import', file: backup });
		else notice = importedMessage(restore(backup, $me));
	}

	async function add() {
		await switchMember(addMember(`Person ${$members.length + 1}`).id);
		await tick();
		nameInput?.select();
	}

	const item =
		'flex w-full items-center gap-2 rounded-md px-2 py-1.5 text-left hover:bg-field focus-visible:ring-2 focus-visible:ring-accent focus-visible:outline-none';
	const quiet =
		'rounded-md px-3 py-1.5 text-muted hover:bg-field hover:text-ink focus-visible:ring-2 focus-visible:ring-accent focus-visible:outline-none';
</script>

{#snippet lockIcon()}
	<svg viewBox="0 0 16 16" class="size-3.5 shrink-0 text-muted" aria-hidden="true">
		<rect x="3.5" y="7" width="9" height="6.5" rx="1.5" fill="none" stroke="currentColor" stroke-width="1.3" />
		<path d="M5.5 7V5a2.5 2.5 0 0 1 5 0v2" fill="none" stroke="currentColor" stroke-width="1.3" />
	</svg>
{/snippet}

<button
	type="button"
	popovertarget="household"
	style="anchor-name: --household"
	class="flex items-center gap-2 rounded-lg bg-field px-3 py-2 text-sm font-medium focus-visible:ring-2 focus-visible:ring-accent focus-visible:outline-none"
>
	<span class="grid size-5 place-items-center rounded-full bg-ink text-[10px] text-page" aria-hidden="true">
		{current?.name.trim().slice(0, 1).toUpperCase() || '?'}
	</span>
	{current?.name || 'Unnamed'}
	<svg viewBox="0 0 16 16" class="size-3.5 text-muted" aria-hidden="true">
		<path d="M4 6l4 4 4-4" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round" />
	</svg>
</button>

<div
	bind:this={menu}
	id="household"
	popover
	style="position-anchor: --household; inset: auto; top: anchor(bottom); right: anchor(right)"
	class="mt-2 w-64 rounded-xl border border-line bg-surface p-2 text-sm text-ink shadow-xl"
>
	<p class="px-2 pt-1 pb-2 text-xs text-muted">Using the app as</p>
	<ul>
		{#each $members as member (member.id)}
			<li>
				<button type="button" class={item} aria-current={member.id === $me} onclick={() => choose(member)}>
					<svg viewBox="0 0 16 16" class="size-3.5 shrink-0 {member.id === $me ? 'text-accent' : 'text-transparent'}" aria-hidden="true">
						<path d="M3.5 8.5l3 3 6-7" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round" />
					</svg>
					<span class="truncate">{member.name || 'Unnamed'}</span>
					{#if member.pin}<span class="ml-auto">{@render lockIcon()}</span><span class="sr-only">, PIN protected</span>{/if}
				</button>
			</li>
		{/each}
	</ul>

	{#if !$locked}
		<div class="mt-2 flex flex-col gap-2 border-t border-line px-2 pt-3 pb-1">
			<label class="flex flex-col gap-1 text-xs text-muted">
				Name
				<input
					bind:this={nameInput}
					class="rounded-md bg-field px-2 py-1.5 text-sm text-ink outline-none focus-visible:ring-2 focus-visible:ring-accent"
					value={current?.name ?? ''}
					oninput={(e) => renameMember($me, e.currentTarget.value)}
				/>
			</label>
			<div class="-mx-3 flex flex-wrap">
				<button type="button" class={quiet} onclick={() => ask({ kind: 'set' })}>{current?.pin ? 'Change PIN' : 'Set PIN'}</button>
				{#if current?.pin}
					<button type="button" class={quiet} onclick={() => ask({ kind: 'remove' })}>Remove PIN</button>
					<button
						type="button"
						class={quiet}
						onclick={() => {
							lock();
							menu?.hidePopover();
						}}
					>
						Lock
					</button>
				{/if}
			</div>
			<label class="flex cursor-pointer items-center gap-2 text-sm">
				<input
					type="checkbox"
					class="accent-accent"
					checked={Boolean(current?.business)}
					onchange={(e) => setBusiness($me, e.currentTarget.checked)}
				/>
				This is a business
			</label>
			{#if !current?.business}
				<label class="flex cursor-pointer items-center gap-2 text-sm">
					<input
						type="checkbox"
						class="accent-accent"
						checked={Boolean(current?.elsewhere)}
						onchange={(e) => setElsewhere($me, e.currentTarget.checked)}
					/>
					Lives at another address
				</label>
			{/if}
			{#if $members.length > 1 && !current?.business}
				<label class="flex flex-col gap-1 text-xs text-muted">
					Toeslagpartner
					<select
						class="rounded-md bg-field px-2 py-1.5 text-sm text-ink outline-none focus-visible:ring-2 focus-visible:ring-accent"
						value={current?.partner ?? ''}
						onchange={(e) => setPartner($me, e.currentTarget.value || undefined)}
					>
						<option value="">None</option>
						{#each $members.filter((member) => member.id !== $me && !member.business) as member (member.id)}
							<option value={member.id}>{member.name || 'Unnamed'}</option>
						{/each}
					</select>
				</label>
			{/if}
		</div>

		<label class="mt-2 flex cursor-pointer items-center gap-2 border-t border-line px-2 pt-3 pb-1">
			<input
				type="checkbox"
				class="accent-accent"
				checked={$householdSettings.benefits}
				onchange={(e) => householdSettings.set({ ...$householdSettings, benefits: e.currentTarget.checked })}
			/>
			Calculate toeslagen
		</label>
		{#if $householdSettings.benefits}
			<ul class="flex flex-col gap-0.5 pb-1 pl-8 pr-2 text-muted">
				{#each benefits as benefit (benefit.id)}
					<li class="flex justify-between gap-2">
						{benefit.purpose} <span class="tabular">{formatMoney(benefit.amount)} a month</span>
					</li>
				{:else}
					<li>None at this income and rent</li>
				{/each}
			</ul>
		{/if}
		<label class="flex items-center justify-between gap-2 px-2 pt-2 pb-1">
			Household currency
			<select
				class="rounded-md bg-field px-2 py-1 font-mono text-sm text-ink outline-none focus-visible:ring-2 focus-visible:ring-accent"
				value={$defaultCurrency}
				onchange={(e) => householdSettings.set({ ...$householdSettings, currency: e.currentTarget.value })}
			>
				{#each Object.keys($currencies).sort() as code (code)}
					<option value={code}>{code}</option>
				{/each}
			</select>
		</label>

		<div class="mt-2 flex flex-col border-t border-line px-1 pt-2">
			<button type="button" class="{quiet} text-left" onclick={exportPlain}>Export my data</button>
			{#if current?.pin}
				<button type="button" class="{quiet} text-left" onclick={() => ask({ kind: 'export' })}>Export encrypted with my PIN</button>
			{/if}
			<button type="button" class="{quiet} text-left" onclick={() => fileInput?.click()}>Import from a file</button>
			<input bind:this={fileInput} type="file" accept="application/json,.json" class="hidden" onchange={importFile} />
		</div>
	{/if}

	<div class="mt-2 flex flex-wrap gap-2 border-t border-line px-2 pt-3 pb-1">
		<button
			type="button"
			class="rounded-md bg-ink px-3 py-1.5 font-medium text-page hover:opacity-90 focus-visible:ring-2 focus-visible:ring-accent focus-visible:ring-offset-2 focus-visible:ring-offset-surface focus-visible:outline-none"
			onclick={add}
		>
			Add person
		</button>
		{#if !$locked && $members.length > 1 && !$myEntries.length}
			<button type="button" class={quiet} onclick={() => removeMember($me)}>Remove {current?.name || 'person'}</button>
		{/if}
	</div>
</div>

<dialog
	bind:this={dialog}
	class="m-auto w-[min(22rem,calc(100vw-2rem))] rounded-xl border border-line bg-surface p-5 text-ink shadow-2xl backdrop:bg-black/30"
	onclose={() => (task = undefined)}
>
	{#if task}
		{#key task}
			<PinForm
				{task}
				ondone={(message) => {
					dialog?.close();
					if (message) notice = message;
				}}
				oncancel={() => dialog?.close()}
			/>
		{/key}
	{/if}
</dialog>

{#if notice}
	<p role="status" class="fixed inset-x-4 bottom-4 mx-auto max-w-md rounded-xl border border-line bg-surface px-4 py-3 text-sm shadow-xl">
		{notice}
	</p>
{/if}
