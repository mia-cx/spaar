<!--
	Every PIN ceremony: open a member, set, change or remove your PIN, and export or import a
	PIN-encrypted backup. Calls `ondone` (with a message to show, if any) after it succeeds;
	shows what to fix otherwise.
-->
<script lang="ts" module>
	import type { EncryptedBackup } from './backup';

	export type PinTask =
		| { kind: 'open'; memberId: string }
		| { kind: 'set' }
		| { kind: 'remove' }
		| { kind: 'export' }
		| { kind: 'import'; file: EncryptedBackup };

	export const importedMessage = (count: number) => `Imported ${count === 1 ? '1 entry' : `${count} entries`}.`;
</script>

<script lang="ts">
	import { backupFileName, backupOf, decrypt, download, encrypt, restore } from './backup';
	import { defaultCurrency, me, members, setPin, switchMember } from './household';
	import { checkPin, PIN_PATTERN } from './pin';

	let { task, ondone, oncancel }: { task: PinTask; ondone: (message?: string) => void; oncancel?: () => void } = $props();

	let current = $state('');
	let next = $state('');
	let repeat = $state('');
	let error = $state('');
	let busy = $state(false);

	const self = $derived($members.find((member) => member.id === $me));
	const target = $derived(task.kind === 'open' ? $members.find((member) => member.id === task.memberId) : self);
	/** Set, change and remove confirm an existing PIN first; the rest always ask for one. */
	const asksPin = $derived(task.kind === 'set' || task.kind === 'remove' ? Boolean(self?.pin) : true);

	const COPY = $derived(
		{
			open: { title: `Open ${target?.name || 'this person'}`, field: 'PIN', action: `Open ${target?.name || 'person'}` },
			set: { title: self?.pin ? 'Change your PIN' : 'Set a PIN', field: 'Current PIN', action: 'Save PIN' },
			remove: { title: 'Remove your PIN', field: 'Current PIN', action: 'Remove PIN' },
			export: { title: 'Export encrypted', field: 'Your PIN', action: 'Export' },
			import: { title: 'Import encrypted backup', field: 'PIN used for this file', action: 'Import' }
		}[task.kind]
	);

	/** Runs the task with the entered PIN: an error message, or a message (possibly empty) for `ondone`. */
	async function run(): Promise<{ error: string } | { done: string | undefined }> {
		switch (task.kind) {
			case 'open':
				return (await switchMember(task.memberId, current)) ? { done: undefined } : { error: 'Wrong PIN. Try again.' };
			case 'set':
			case 'remove':
				return (await setPin(task.kind === 'set' ? next : undefined, current)) ? { done: undefined } : { error: 'Wrong PIN. Try again.' };
			case 'export': {
				if (!self?.pin || !(await checkPin(self.pin, current))) return { error: 'Wrong PIN. Try again.' };
				download(backupFileName(self.name, true), await encrypt(backupOf(self.id, self.name, defaultCurrency.get()), current));
				return { done: undefined };
			}
			case 'import': {
				const backup = await decrypt(task.file, current);
				if (!backup) return { error: 'Wrong PIN for this file. Try again.' };
				return { done: importedMessage(restore(backup, $me)) };
			}
		}
	}

	async function submit(event: SubmitEvent) {
		event.preventDefault();
		error = '';
		if (task.kind === 'set' && !PIN_PATTERN.test(next)) return void (error = 'Use 4 to 8 digits.');
		if (task.kind === 'set' && next !== repeat) return void (error = 'The PINs don’t match.');
		busy = true;
		const result = await run();
		busy = false;
		if ('error' in result) {
			error = result.error;
			current = '';
			return;
		}
		ondone(result.done);
	}

	const input =
		'tabular rounded-md bg-field px-3 py-2 text-lg tracking-[0.4em] text-ink outline-none focus-visible:ring-2 focus-visible:ring-accent';
</script>

{#snippet pinField(label: string, value: () => string, set: (value: string) => void, autofocus = false)}
	<label class="flex flex-col gap-1 text-sm text-muted">
		{label}
		<!-- svelte-ignore a11y_autofocus -->
		<input
			type="password"
			inputmode="numeric"
			autocomplete="off"
			maxlength="8"
			class={input}
			{autofocus}
			value={value()}
			oninput={(e) => set(e.currentTarget.value.replace(/\D/g, ''))}
		/>
	</label>
{/snippet}

<form class="flex flex-col gap-4" onsubmit={submit}>
	<h2 class="font-semibold">{COPY.title}</h2>
	{#if asksPin}
		{@render pinField(COPY.field, () => current, (v) => (current = v), true)}
	{/if}
	{#if task.kind === 'set'}
		{@render pinField('New PIN', () => next, (v) => (next = v), !asksPin)}
		{@render pinField('Repeat new PIN', () => repeat, (v) => (repeat = v))}
	{/if}
	<p class="min-h-5 text-sm text-spend" role="alert">{error}</p>
	<div class="flex justify-end gap-2">
		{#if oncancel}
			<button
				type="button"
				class="rounded-md px-3 py-2 text-sm text-muted hover:bg-field hover:text-ink focus-visible:ring-2 focus-visible:ring-accent focus-visible:outline-none"
				onclick={oncancel}
			>
				Cancel
			</button>
		{/if}
		<button
			disabled={busy}
			class="rounded-md bg-ink px-4 py-2 text-sm font-medium text-page hover:opacity-90 focus-visible:ring-2 focus-visible:ring-accent focus-visible:ring-offset-2 focus-visible:ring-offset-surface focus-visible:outline-none disabled:opacity-60"
		>
			{COPY.action}
		</button>
	</div>
</form>
