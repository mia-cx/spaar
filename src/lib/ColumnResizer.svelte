<!--
	Drag handle on a header cell's right edge. Place it inside a `relative` <th>.
	Drag or use the arrow keys to resize; double-click or press Delete to reset.
-->
<script lang="ts">
	let {
		label,
		width,
		onresize
	}: { label: string; width: number; onresize: (width: number | undefined) => void } = $props();

	const MIN = 64;
	const STEP = 16;

	let start: { x: number; width: number } | undefined;

	const clamp = (value: number) => Math.max(MIN, Math.round(value));

	function onpointerdown(event: PointerEvent) {
		event.preventDefault();
		(event.currentTarget as HTMLElement).setPointerCapture(event.pointerId);
		start = { x: event.clientX, width };
	}

	function onpointermove(event: PointerEvent) {
		if (start) onresize(clamp(start.width + event.clientX - start.x));
	}

	function onkeydown(event: KeyboardEvent) {
		const change = { ArrowLeft: -STEP, ArrowRight: STEP }[event.key];
		if (change) onresize(clamp(width + change));
		else if (event.key === 'Delete' || event.key === 'Backspace') onresize(undefined);
		else return;
		event.preventDefault();
	}
</script>

<!-- A focusable separator is the ARIA pattern for a resize handle; Svelte's lint counts separators as static. -->
<!-- svelte-ignore a11y_no_noninteractive_tabindex, a11y_no_noninteractive_element_interactions -->
<div
	role="separator"
	aria-orientation="vertical"
	aria-label="Resize {label}"
	aria-valuenow={width}
	aria-valuemin={MIN}
	tabindex="0"
	class="group absolute top-0 -right-1.5 z-10 flex h-full w-3 cursor-col-resize touch-none justify-center outline-none"
	{onpointerdown}
	{onpointermove}
	onpointerup={() => (start = undefined)}
	ondblclick={() => onresize(undefined)}
	{onkeydown}
>
	<span class="h-full w-0.5 rounded-full bg-transparent group-hover:bg-accent group-focus-visible:bg-accent group-active:bg-accent"></span>
</div>
