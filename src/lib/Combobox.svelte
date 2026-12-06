<!--
	A text field with suggestions: type anything, or pick from the list. The caret, ArrowDown or
	Alt+ArrowDown opens every suggestion; typing narrows them to those containing the text. Arrow keys
	move through the list, Enter picks, Escape closes. Follows the ARIA combobox pattern; the list
	opens in the top layer, so table cells don't clip it.
-->
<script lang="ts">
	interface Props {
		value: string;
		options: readonly string[];
		label: string;
		placeholder?: string;
		/** Classes for the text field. */
		class?: string;
		onvalue: (value: string) => void;
	}

	let { value, options, label, placeholder, class: field = '', onvalue }: Props = $props();

	const id = $props.id();
	let input = $state<HTMLInputElement>();
	let list = $state<HTMLElement>();
	let open = $state(false);
	/** Typing narrows the list to matches; opening it from the caret or keyboard shows every suggestion. */
	let narrowed = $state(false);
	let active = $state(-1);

	const query = $derived(value.trim().toLowerCase());
	// While typing, what's typed is already the value: only other matches are worth suggesting.
	const shown = $derived(
		narrowed && query ? options.filter((option) => option !== value && option.toLowerCase().includes(query)) : options
	);

	$effect(() => {
		if (!list) return;
		if (open && shown.length) list.showPopover();
		else if (list.matches(':popover-open')) list.hidePopover();
	});

	function show(everything: boolean) {
		narrowed = !everything;
		active = everything ? options.indexOf(value) : -1;
		open = true;
	}

	function pick(option: string) {
		onvalue(option);
		open = false;
		active = -1;
	}

	function keydown(event: KeyboardEvent) {
		if (event.key === 'ArrowDown' || event.key === 'ArrowUp') {
			event.preventDefault();
			if (!open) return show(true);
			if (!shown.length) return;
			const step = event.key === 'ArrowDown' ? 1 : -1;
			active = (active + step + shown.length) % shown.length;
			document.getElementById(`${id}-${active}`)?.scrollIntoView({ block: 'nearest' });
		} else if (event.key === 'Enter' && open && shown[active] !== undefined) {
			event.preventDefault();
			pick(shown[active]);
		} else if (event.key === 'Escape' && open) {
			event.preventDefault();
			event.stopPropagation();
			open = false;
		}
	}
</script>

<div class="relative flex w-full min-w-0 items-center" style="anchor-name: --combobox-{id}">
	<input
		bind:this={input}
		role="combobox"
		aria-label={label}
		aria-expanded={open && shown.length > 0}
		aria-controls="{id}-list"
		aria-autocomplete="list"
		aria-activedescendant={open && active >= 0 ? `${id}-${active}` : undefined}
		autocomplete="off"
		class="{field} pr-7"
		{placeholder}
		{value}
		oninput={(event) => {
			onvalue(event.currentTarget.value);
			show(false);
		}}
		onkeydown={keydown}
		onblur={() => (open = false)}
	/>
	<button
		type="button"
		tabindex="-1"
		aria-label="Show suggestions for {label}"
		class="absolute right-1 grid size-6 place-items-center rounded text-muted hover:text-ink"
		onpointerdown={(event) => event.preventDefault()}
		onclick={() => {
			if (open) return void (open = false);
			input?.focus();
			show(true);
		}}
	>
		<svg viewBox="0 0 16 16" class="size-3.5" aria-hidden="true">
			<path d="M4 6l4 4 4-4" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round" />
		</svg>
	</button>
</div>

<!-- Options are picked with the pointer or from the field's keyboard handling, so they take no focus of their own. -->
<!-- svelte-ignore a11y_click_events_have_key_events -->
<ul
	bind:this={list}
	id="{id}-list"
	role="listbox"
	aria-label={label}
	popover="manual"
	style="position-anchor: --combobox-{id}; inset: auto; top: anchor(bottom); left: anchor(left); min-width: anchor-size(width)"
	class="mt-1 max-h-64 overflow-auto rounded-lg border border-line bg-surface p-1 text-sm text-ink shadow-xl"
>
	{#each shown as option, index (option)}
		<li
			id="{id}-{index}"
			role="option"
			aria-selected={index === active}
			class="cursor-pointer rounded-md px-2 py-1.5 hover:bg-field aria-selected:bg-field {option === value ? 'font-medium' : ''}"
			onpointerdown={(event) => event.preventDefault()}
			onclick={() => pick(option)}
		>
			{option}
		</li>
	{/each}
</ul>
