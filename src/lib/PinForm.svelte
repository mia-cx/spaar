<!--
	Every PIN ceremony: open a member, set or change your PIN, or remove it.
	Calls `ondone` after it succeeds; shows what to fix otherwise.
-->
<script lang="ts" module>
	export type PinTask = { kind: 'open'; memberId: string } | { kind: 'set' } | { kind: 'remove' };
</script>

<script lang="ts">
	import { me, members, setPin, switchMember } from './household';
	import { PIN_PATTERN } from './pin';

	let { task, ondone, oncancel }: { task: PinTask; ondone: () => void; oncancel?: () => void } = $props();

	let current = $state('');
	let next = $state('');
	let repeat = $state('');
	let error = $state('');
	let busy = $state(false);

	const self = $derived($members.find((member) => member.id === $me));
	const target = $derived(task.kind === 'open' ? $members.find((member) => member.id === task.memberId) : self);
	const needsCurrent = $derived(task.kind !== 'open' && Boolean(self?.pin));

	const title = $derived(
		task.kind === 'open'
			? `Open ${target?.name || 'this person'}`
			: task.kind === 'remove'
				? 'Remove your PIN'
				: self?.pin
					? 'Change your PIN'
					: 'Set a PIN'
	);
	const action = $derived(
		task.kind === 'open' ? `Open ${target?.name || 'person'}` : task.kind === 'remove' ? 'Remove PIN' : 'Save PIN'
	);

	async function submit(event: SubmitEvent) {
		event.preventDefault();
		error = '';
		if (task.kind === 'set' && !PIN_PATTERN.test(next)) return void (error = 'Use 4 to 8 digits.');
		if (task.kind === 'set' && next !== repeat) return void (error = 'The PINs don’t match.');
		busy = true;
		const ok =
			task.kind === 'open'
				? await switchMember(task.memberId, current)
				: await setPin(task.kind === 'set' ? next : undefined, current);
		busy = false;
		if (!ok) {
			error = 'Wrong PIN. Try again.';
			current = '';
			return;
		}
		ondone();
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
	<h2 class="font-semibold">{title}</h2>
	{#if task.kind === 'open' || needsCurrent}
		{@render pinField(task.kind === 'open' ? 'PIN' : 'Current PIN', () => current, (v) => (current = v), true)}
	{/if}
	{#if task.kind === 'set'}
		{@render pinField('New PIN', () => next, (v) => (next = v), !needsCurrent)}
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
			{action}
		</button>
	</div>
</form>
