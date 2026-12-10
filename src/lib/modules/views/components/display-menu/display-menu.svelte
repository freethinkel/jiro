<script lang="ts">
	import ChartColumn from '@lucide/svelte/icons/chart-column';
	import Columns3 from '@lucide/svelte/icons/columns-3';
	import List from '@lucide/svelte/icons/list';
	import { GROUP, type Grouping, type Ordering } from '#lib/modules/issue/model/grouping.ts';
	import { displays, PROPS, setDisplay, shownProps, type Mode } from '#lib/modules/views/model/display.model.ts';
	import type { Box } from '#lib/shared/helpers/ui.ts';
	import { Popover } from '#lib/shared/components/popover/index.ts';

	// Display: list or board, grouping, ordering, the properties a row shows; and saving the view as it is now
	let {
		anchor,
		owner,
		view,
		mode,
		onsave,
		onclose
	}: { anchor: Box; owner: Element; /** The view's id. */ view: string; mode: Mode; /** Save as a view of this name. */ onsave: (name: string) => void; onclose: () => void } = $props();

	const display = $derived($displays[view] ?? {});
	const show = $derived(shownProps(display));
	const seg = 'flex h-control flex-1 items-center justify-center gap-1.5 rounded-md text-control';
	let name = $state('');
</script>

<Popover {anchor} {owner} label="Display" class="w-72 gap-3 p-3" {onclose}>
<!-- display: contents in the popup, whose box lays the parts out; a column of its own in the sheet -->
<div class="contents max-md:flex max-md:flex-col max-md:gap-4 max-md:px-2">
	<div class="flex gap-1 rounded-lg border p-0.5">
		{#each [{ m: 'list', label: 'List', Icon: List }, { m: 'board', label: 'Board', Icon: Columns3 }, { m: 'insights', label: 'Insights', Icon: ChartColumn }] as const as { m, label, Icon } (m)}
			<button class="{seg} {mode === m ? 'bg-selected text-text' : 'text-text-muted hover:text-text'}" aria-pressed={mode === m} title="{label} (G {m[0].toUpperCase()})" onclick={() => setDisplay(view, { mode: m })}><Icon class="size-icon-sm" />{label}</button>
		{/each}
	</div>
	{#if mode === 'list'}
		<label class="flex items-center justify-between gap-2 text-text-muted">
			Grouping
			<select class="h-control rounded-md border bg-card px-1.5 text-text" value={display.group ?? GROUP} onchange={(e) => setDisplay(view, { group: e.currentTarget.value as Grouping })}>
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
		<select class="h-control rounded-md border bg-card px-1.5 text-text" value={display.order ?? 'jira'} onchange={(e) => setDisplay(view, { order: e.currentTarget.value as Ordering })}>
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
		<span class="text-small text-text-muted">Properties</span>
		<div class="flex flex-wrap gap-1">
			{#each PROPS as p (p)}
				<button
					class="h-chip rounded-md border px-2.5 text-control capitalize {show.includes(p) ? 'border-accent/40 bg-accent-tint text-text' : 'text-text-muted hover:bg-hover'}"
					aria-pressed={show.includes(p)}
					onclick={() => setDisplay(view, { show: show.includes(p) ? show.filter((x) => x !== p && x !== 'mrs') : [...show.filter((x) => x !== 'mrs'), p] })}>{p}</button
				>
			{/each}
			<button class="h-chip rounded-md border px-2.5 text-control {show.includes('mrs') ? 'border-accent/40 bg-accent-tint text-text' : 'text-text-muted hover:bg-hover'}" aria-pressed={show.includes('mrs')} onclick={() => setDisplay(view, { mrs: !show.includes('mrs') })}>Merge requests</button>
		</div>
	</div>
	<!-- this view with its filter and display, as a favourite Jira filter under Filters -->
	<form class="flex gap-1.5 border-t pt-3" onsubmit={(e) => (e.preventDefault(), onsave(name.trim()))}>
		<input class="h-control min-w-0 flex-1 rounded-md border bg-card px-2 placeholder:text-text-faint" placeholder="Save as filter…" bind:value={name} />
		<button class="h-control rounded-md border px-2 text-control text-text-muted hover:bg-hover hover:text-text disabled:opacity-50" disabled={!name.trim()}>Save</button>
	</form>
</div>
</Popover>
