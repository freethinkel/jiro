<script lang="ts">
	import Columns3 from '@lucide/svelte/icons/columns-3';
	import List from '@lucide/svelte/icons/list';
	import type { Grouping, Ordering } from '#lib/modules/issue/model/grouping.ts';
	import { displays, PROPS, setDisplay, shownProps } from '#lib/modules/views/model/display.model.ts';
	import { dismissOn, place, type Box } from '#lib/shared/helpers/ui.ts';

	// Display: list or board, grouping, ordering, the properties a row shows; and saving the view as it is now
	let {
		anchor,
		owner,
		view,
		mode,
		onsave,
		onclose
	}: { anchor: Box; owner: Element; /** The view's id. */ view: string; mode: 'list' | 'board'; /** Save as a view of this name. */ onsave: (name: string) => void; onclose: () => void } = $props();

	const display = $derived($displays[view] ?? {});
	const show = $derived(shownProps(display));
	const seg = 'flex h-7 flex-1 items-center justify-center gap-1.5 rounded-md text-[0.75rem]';
	let name = $state('');

	let el = $state<HTMLDivElement>();
	let at = $state({ x: -9999, y: 0 });
	$effect(() => {
		if (!el) return;
		at = place(anchor, el.offsetWidth, el.offsetHeight, innerWidth, innerHeight);
		return dismissOn(() => [el, owner], onclose);
	});
</script>

<div bind:this={el} class="fixed z-40 flex w-72 flex-col gap-3 rounded-lg border bg-card p-3 text-text shadow-xl" style:left="{at.x}px" style:top="{at.y}px" role="dialog" aria-label="Display">
	<div class="flex gap-1 rounded-lg border p-0.5">
		{#each [{ m: 'list', label: 'List', Icon: List }, { m: 'board', label: 'Board', Icon: Columns3 }] as const as { m, label, Icon } (m)}
			<button class="{seg} {mode === m ? 'bg-selected text-text' : 'text-text-muted hover:text-text'}" aria-pressed={mode === m} title="{label} (G {m[0].toUpperCase()})" onclick={() => setDisplay(view, { mode: m })}><Icon class="size-3.5" />{label}</button>
		{/each}
	</div>
	{#if mode === 'list'}
		<label class="flex items-center justify-between gap-2 text-text-muted">
			Grouping
			<select class="h-7 rounded-md border bg-card px-1.5 text-text" value={display.group ?? 'cat'} onchange={(e) => setDisplay(view, { group: e.currentTarget.value as Grouping })}>
				<option value="cat">Status category</option>
				<option value="status">Status</option>
				<option value="assignee">Assignee</option>
				<option value="type">Type</option>
				<option value="priority">Priority</option>
				<option value="none">No grouping</option>
			</select>
		</label>
	{/if}
	<label class="flex items-center justify-between gap-2 text-text-muted">
		Ordering
		<select class="h-7 rounded-md border bg-card px-1.5 text-text" value={display.order ?? 'jira'} onchange={(e) => setDisplay(view, { order: e.currentTarget.value as Ordering })}>
			<option value="jira">As Jira orders</option>
			<option value="updated">Last updated</option>
			<option value="created">Last created</option>
			<option value="key">Key</option>
			<option value="priority">Priority</option>
			<option value="status">Status</option>
			<option value="assignee">Assignee</option>
			<option value="type">Type</option>
			<option value="summary">Title</option>
		</select>
	</label>
	<div class="flex flex-col gap-1.5 border-t pt-3">
		<span class="text-[0.75rem] text-text-muted">Properties</span>
		<div class="flex flex-wrap gap-1">
			{#each PROPS as p (p)}
				<button
					class="h-6 rounded-md border px-2 text-[0.75rem] capitalize {show.includes(p) ? 'border-accent/40 bg-accent-tint text-text' : 'text-text-muted hover:bg-hover'}"
					aria-pressed={show.includes(p)}
					onclick={() => setDisplay(view, { show: show.includes(p) ? show.filter((x) => x !== p) : [...show, p] })}>{p}</button
				>
			{/each}
		</div>
	</div>
	<!-- this view with its filter and display, under a name of its own in the sidebar -->
	<form class="flex gap-1.5 border-t pt-3" onsubmit={(e) => (e.preventDefault(), onsave(name.trim()))}>
		<input class="h-7 min-w-0 flex-1 rounded-md border bg-card px-2 outline-none placeholder:text-text-faint focus:border-accent" placeholder="Save as view…" bind:value={name} />
		<button class="h-7 rounded-md border px-2 text-[0.75rem] text-text-muted hover:bg-hover hover:text-text disabled:opacity-50" disabled={!name.trim()}>Save</button>
	</form>
</div>
