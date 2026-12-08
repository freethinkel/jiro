<script lang="ts">
	import Plus from '@lucide/svelte/icons/plus';
	import X from '@lucide/svelte/icons/x';
	import Inbox from '@lucide/svelte/icons/inbox';
	import PenLine from '@lucide/svelte/icons/pen-line';
	import Clock from '@lucide/svelte/icons/clock';
	import Filter from '@lucide/svelte/icons/filter';
	import Kanban from '@lucide/svelte/icons/square-kanban';
	import ChevronDown from '@lucide/svelte/icons/chevron-down';
	import LogOut from '@lucide/svelte/icons/log-out';
	import Search from '@lucide/svelte/icons/search';
	import Triangle from '@lucide/svelte/icons/triangle';
	import type { View } from '#lib/jira.ts';
	import { boards, BUILTIN, custom, filters, issues, listed, lists, me, projects, saveViews, seen, unread } from '#lib/store.ts';
	import { recall, remember } from '#lib/ui.ts';
	import Avatar from './Avatar.svelte';
	import ProjectIcon from './ProjectIcon.svelte';

	let { current, onpick, onsearch, onsignout }: { current: string; onpick: (id: string) => void; onsearch: () => void; onsignout: () => void } = $props();

	// how many of a view's issues changed since the user last looked at them
	const fresh = (id: string) => listed($issues, $lists, id).filter((i) => unread($seen, i)).length;
	const ICONS: Record<string, typeof Inbox> = { mine: Inbox, reported: PenLine, recent: Clock };
	const item = (on: boolean) => `group flex h-7 w-full items-center gap-2 rounded-md px-2 text-left text-text ${on ? 'bg-selected' : 'hover:bg-hover'}`;
	// the site's first label names the workspace, as Atlassian does: acme.atlassian.net is "acme"
	const workspace = $derived($me ? new URL($me.site).hostname.split('.')[0] : '');

	// collapsed sections, remembered
	let closed = $state(recall<Record<string, boolean>>('sections', {}));
	const toggle = (name: string) => remember('sections', (closed = { ...closed, [name]: !closed[name] }));

	let adding = $state<HTMLDialogElement>();
	let name = $state('');
	let jql = $state('');

	function add(e: SubmitEvent) {
		e.preventDefault();
		const v: View = { id: `v-${Date.now().toString(36)}`, name: name.trim(), jql: jql.trim(), custom: true };
		saveViews([...$custom, v]);
		name = jql = '';
		adding!.close();
		onpick(v.id);
	}
</script>

{#snippet entry(v: View, Icon?: typeof Inbox)}
	<!-- svelte-ignore a11y_click_events_have_key_events, a11y_no_static_element_interactions -->
	<div class={item(current === v.id)} role="button" tabindex="0" onclick={() => onpick(v.id)} onkeydown={(e) => e.key === 'Enter' && onpick(v.id)} title={v.jql}>
		{#if Icon}<Icon class="size-4 shrink-0 text-text-muted" />{:else if v.id.startsWith('p-')}<ProjectIcon name={v.name} avatar={v.avatar} />{:else if v.board}<Kanban class="size-4 shrink-0 text-text-muted" />{:else}<Filter class="size-4 shrink-0 text-text-muted" />{/if}
		<span class="flex-1 truncate">{v.name}</span>
		{#if fresh(v.id)}<span class="text-[11px] font-medium text-accent tabular-nums" title="Updated since you looked">{fresh(v.id)}</span>{/if}
		{#if v.custom}
			<button class="hidden size-4 place-items-center rounded text-text-faint group-hover:grid hover:text-text" aria-label="Remove view" onclick={(e) => (e.stopPropagation(), saveViews($custom.filter((c) => c.id !== v.id)))}><X class="size-3" /></button>
		{/if}
	</div>
{/snippet}

<!-- a section's heading folds it, Linear's way: the name and a small triangle -->
{#snippet section(name: string, views: readonly View[], add?: () => void)}
	<div class="group/s mt-4 mb-0.5 flex h-6 items-center px-2 text-[12px] font-medium text-text-faint">
		<button class="flex items-center gap-1.5 rounded hover:text-text-muted" aria-expanded={!closed[name]} onclick={() => toggle(name)}>
			{name}<Triangle class="size-1.5 fill-current transition-transform {closed[name] ? 'rotate-90' : 'rotate-180'}" />
		</button>
		{#if add}
			<button class="ml-auto hidden size-5 place-items-center rounded group-hover/s:grid hover:bg-hover hover:text-text" aria-label="New view" title="New view from JQL" onclick={add}><Plus class="size-3.5" /></button>
		{/if}
	</div>
	{#if !closed[name]}{#each views as v (v.id)}{@render entry(v)}{/each}{/if}
{/snippet}

<nav class="flex h-full w-full flex-col gap-px overflow-y-auto bg-sidebar px-2 pb-2">
	<div class="flex h-12 shrink-0 items-center gap-1">
		<button class="flex h-8 min-w-0 items-center gap-2 rounded-md px-2 hover:bg-hover" popovertarget="workspace" title={$me?.site}>
			<span class="grid size-5 shrink-0 place-items-center rounded-md bg-accent text-[11px] font-semibold text-white uppercase">{workspace[0]}</span>
			<span class="truncate font-medium text-text">{workspace}</span>
			<ChevronDown class="size-3.5 shrink-0 text-text-faint" />
		</button>
		<button class="ml-auto grid size-7 shrink-0 place-items-center rounded-md text-text-muted hover:bg-hover hover:text-text" aria-label="Search" title="Search (/)" onclick={onsearch}><Search class="size-4" /></button>
	</div>
	{#if $me}
		<!-- a native popover: light dismiss and Esc come with it -->
		<div id="workspace" popover class="fixed top-12 left-2 m-0 w-60 rounded-lg border bg-card p-1 text-text shadow-xl">
			<div class="flex items-center gap-2 px-2 py-1.5">
				<Avatar user={$me.user} />
				<span class="min-w-0 flex-1 truncate">{$me.user.name}</span>
			</div>
			<div class="truncate px-2 pb-1.5 text-[12px] text-text-faint">{$me.site.replace(/^https:\/\//, '')}</div>
			<button class="flex h-7 w-full items-center gap-2 rounded-md px-2 text-left hover:bg-hover" onclick={onsignout}><LogOut class="size-3.5 text-text-muted" />Sign out</button>
		</div>
	{/if}

	{#each BUILTIN as v (v.id)}{@render entry(v, ICONS[v.id])}{/each}

	{@render section('Views', $custom, () => adding!.showModal())}
	{#if !$custom.length && !closed.Views}
		<button class="flex h-7 items-center gap-2 rounded-md px-2 text-text-faint hover:bg-hover hover:text-text" onclick={() => adding!.showModal()}><Plus class="size-4" />New view</button>
	{/if}
	{#if $filters.length}{@render section('Filters', $filters)}{/if}
	{#if $boards.length}{@render section('Boards', $boards)}{/if}
	{#if $projects.length}{@render section('Projects', $projects)}{/if}
</nav>

<dialog bind:this={adding} class="m-auto w-[480px] max-w-[calc(100vw-2rem)] rounded-xl border bg-surface p-0 text-text shadow-2xl backdrop:bg-black/40">
	<form class="flex flex-col gap-3 p-4" onsubmit={add}>
		<h2 class="font-medium">New view</h2>
		<input class="h-8 rounded-md border bg-card px-2 outline-none focus:border-accent" placeholder="Name" bind:value={name} required />
		<textarea class="min-h-20 rounded-md border bg-card px-2 py-1.5 font-mono text-[12px] outline-none focus:border-accent" placeholder={'project = ABC AND sprint in openSprints()'} bind:value={jql} required></textarea>
		<div class="flex justify-end gap-2">
			<button type="button" class="h-7 rounded-md border px-3 hover:bg-hover" onclick={() => adding!.close()}>Cancel</button>
			<button class="h-7 rounded-md bg-accent px-3 text-white hover:brightness-110">Add view</button>
		</div>
	</form>
</dialog>
