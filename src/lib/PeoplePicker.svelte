<!-- Chooses whose entries the overview counts. At least one person stays in. -->
<script lang="ts">
	import { members } from './household';
	import { overviewHidden, toggleOverviewMember } from './view';

	const included = $derived($members.filter((member) => !$overviewHidden.includes(member.id)));
	const summary = $derived(
		included.length === $members.length ? 'Everyone' : included.map((member) => member.name || 'Unnamed').join(', ')
	);
</script>

<button
	type="button"
	popovertarget="people"
	style="anchor-name: --people"
	class="flex max-w-64 items-center gap-2 rounded-md bg-field px-2 py-1.5 text-ink hover:bg-line focus-visible:ring-2 focus-visible:ring-accent focus-visible:outline-none"
>
	<span class="text-muted">People</span>
	<span class="truncate">{summary}</span>
	<svg viewBox="0 0 16 16" class="size-3.5 shrink-0 text-muted" aria-hidden="true">
		<path d="M4 6l4 4 4-4" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round" />
	</svg>
</button>

<div
	id="people"
	popover
	style="position-anchor: --people; inset: auto; top: anchor(bottom); right: anchor(right)"
	class="mt-2 w-60 rounded-xl border border-line bg-surface p-2 text-sm text-ink shadow-xl"
>
	<ul>
		{#each $members as member (member.id)}
			{@const checked = !$overviewHidden.includes(member.id)}
			<li>
				<label class="flex cursor-pointer items-center gap-2 rounded-md px-2 py-1.5 hover:bg-field/60">
					<input
						type="checkbox"
						class="accent-accent"
						{checked}
						disabled={checked && included.length === 1}
						onchange={() => toggleOverviewMember(member.id)}
					/>
					<span class="mr-auto">{member.name || 'Unnamed'}</span>
					{#if member.business}<span class="text-xs text-muted">Business</span>{:else if member.elsewhere}<span class="text-xs text-muted">Other address</span>{/if}
				</label>
			</li>
		{/each}
	</ul>
</div>
