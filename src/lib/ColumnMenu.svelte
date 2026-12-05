<!-- Shows, hides and reorders the entries table's columns. Header cells can also be dragged to reorder. -->
<script lang="ts">
	import { moveColumn, resetColumns, toggleColumn } from './view';

	let { columns }: { columns: { key: string; label: string; hidden: boolean }[] } = $props();

	const keys = $derived(columns.map((column) => column.key));
	const shown = $derived(columns.filter((column) => !column.hidden).length);

	const icon =
		'grid size-7 place-items-center rounded-md text-muted hover:bg-field hover:text-ink focus-visible:ring-2 focus-visible:ring-accent focus-visible:outline-none disabled:opacity-30 disabled:hover:bg-transparent';
</script>

{#snippet arrow(path: string)}
	<svg viewBox="0 0 16 16" class="size-3.5" aria-hidden="true">
		<path d={path} fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round" />
	</svg>
{/snippet}

<button
	type="button"
	popovertarget="columns"
	style="anchor-name: --columns"
	class="flex items-center gap-2 rounded-md px-3 py-1.5 text-sm text-muted hover:bg-field hover:text-ink focus-visible:ring-2 focus-visible:ring-accent focus-visible:outline-none"
>
	<svg viewBox="0 0 16 16" class="size-4" aria-hidden="true">
		<path d="M2.5 3.5h11v9h-11zM6.5 3.5v9M10 3.5v9" fill="none" stroke="currentColor" stroke-width="1.3" stroke-linejoin="round" />
	</svg>
	Columns
</button>

<div
	id="columns"
	popover
	style="position-anchor: --columns; inset: auto; top: anchor(bottom); right: anchor(right)"
	class="mt-2 w-64 rounded-xl border border-line bg-surface p-2 text-sm text-ink shadow-xl"
>
	<ul>
		{#each columns as column, index (column.key)}
			<li class="flex items-center gap-1 rounded-md px-1 hover:bg-field/60">
				<label class="flex flex-1 cursor-pointer items-center gap-2 px-1 py-1.5">
					<input
						type="checkbox"
						class="accent-accent"
						checked={!column.hidden}
						disabled={!column.hidden && shown === 1}
						onchange={() => toggleColumn(column.key)}
					/>
					{column.label}
				</label>
				<button type="button" class={icon} aria-label="Move {column.label} left" disabled={index === 0} onclick={() => moveColumn(keys, column.key, index - 1)}>
					{@render arrow('M10 4L6 8l4 4')}
				</button>
				<button
					type="button"
					class={icon}
					aria-label="Move {column.label} right"
					disabled={index === columns.length - 1}
					onclick={() => moveColumn(keys, column.key, index + 1)}
				>
					{@render arrow('M6 4l4 4-4 4')}
				</button>
			</li>
		{/each}
	</ul>
	<div class="mt-2 border-t border-line px-1 pt-2">
		<button
			type="button"
			class="rounded-md px-2 py-1.5 text-muted hover:bg-field hover:text-ink focus-visible:ring-2 focus-visible:ring-accent focus-visible:outline-none"
			onclick={resetColumns}
		>
			Reset columns
		</button>
	</div>
</div>
