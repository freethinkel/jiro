<script lang="ts" module>
	import { kept } from '#lib/shared/helpers/ui.ts';

	/** The sections folded, by name. */
	const closed = kept<Record<string, boolean>>('sections', {});
</script>

<script lang="ts">
	import Plus from '@lucide/svelte/icons/plus';
	import X from '@lucide/svelte/icons/x';
	import Inbox from '@lucide/svelte/icons/inbox';
	import Bell from '@lucide/svelte/icons/bell';
	import PenLine from '@lucide/svelte/icons/pen-line';
	import Clock from '@lucide/svelte/icons/clock';
	import Filter from '@lucide/svelte/icons/filter';
	import Kanban from '@lucide/svelte/icons/square-kanban';
	import Rocket from '@lucide/svelte/icons/rocket';
	import ChevronDown from '@lucide/svelte/icons/chevron-down';
	import Check from '@lucide/svelte/icons/check';
	import LogOut from '@lucide/svelte/icons/log-out';
	import Search from '@lucide/svelte/icons/search';
	import SquarePen from '@lucide/svelte/icons/square-pen';
	import Triangle from '@lucide/svelte/icons/triangle';
	import type { View } from '#lib/shared/jira/api.ts';
	import Eye from '@lucide/svelte/icons/eye';
	import EyeOff from '@lucide/svelte/icons/eye-off';
	import ChevronsDownUp from '@lucide/svelte/icons/chevrons-down-up';
	import ChevronsUpDown from '@lucide/svelte/icons/chevrons-up-down';
	import { Picker } from '#lib/shared/components/picker/index.ts';
	import type { Box } from '#lib/shared/helpers/ui.ts';
	import { RELEASES, releases } from '#lib/modules/views/model/index.ts';
	import { boards, BUILTIN, fillInbox, filters, hiddenBoards, hideBoards, INBOX, toggleBoard, listed, lists, notifyInbox, projects, searchFor, sync, unfavourite, unreadInbox } from '#lib/modules/views/model/index.ts';
	import { InboxList } from '#lib/modules/views/components/inbox-list/index.ts';
	import { issues, seen, unread } from '#lib/modules/issue/model/index.ts';
	import { accounts, error, fail, me, offline } from '#lib/modules/session/model/index.ts';
	import { switchTo } from '#lib/modules/app/model/index.ts';
	import { Avatar } from '#lib/shared/components/avatar/index.ts';
	import { ProjectIcon } from '#lib/shared/components/project-icon/index.ts';
	import { Sheet } from '#lib/shared/components/sheet/index.ts';
	import { MediaQuery } from 'svelte/reactivity';

	let {
		current,
		onpick,
		onissue,
		onsearch,
		onnew,
		onsignout
	}: { current: string; onpick: (id: string) => void; /** An issue picked in Inbox. */ onissue: (key: string) => void; onsearch: () => void; /** New issue. */ onnew: () => void; onsignout: () => void } = $props();

	let inboxEl = $state<HTMLElement>();
	// the popover's list is made while it is open: hidden, it would still follow every change to an issue
	let inboxOpen = $state(false);
	// a phone opens Inbox in a bottom sheet, a wider screen in a popover under the sidebar's head
	const phone = new MediaQuery('(max-width: 767px)');
	let inboxSheet = $state(false);
	function openInbox() {
		if (phone.current) inboxSheet = true;
		sync(INBOX, true).then(fillInbox);
	}
	// mentions and failed pipelines as system notifications while the tab is in the background
	$effect(() => notifyInbox((k) => onissue(k)));

	// how many of a view's issues changed since the user last looked at them
	// Inbox counts its unread events; a view, its issues updated since looked at
	const fresh = (id: string) => listed($issues, $lists, id).filter((i) => unread($seen, i)).length;
	const ICONS: Record<string, typeof Inbox> = { mine: Inbox, reported: PenLine, recent: Clock };
	// the views a shade quieter than the page, the current one full strength: the sidebar doesn't compete with the list
	const item = (on: boolean) => `pressable group flex h-control w-full items-center gap-2 rounded-md px-2 text-left max-md:gap-3 max-md:px-3 ${on ? "bg-selected text-text" : "text-text-muted max-md:text-text hover:bg-hover hover:text-text"}`;
	// the site's first label names the workspace, as Atlassian does: acme.atlassian.net is "acme"
	const host = (site: string) => new URL(site).hostname.split('.')[0];
	const workspace = $derived($me ? host($me.site) : '');

	// boards hidden on this site, listed only while "N hidden" is open
	const hidden = $derived($hiddenBoards[$me?.site ?? ''] ?? []);
	let showHidden = $state(false);

	const toggle = (name: string) => closed.set({ ...$closed, [name]: !$closed[name] });

	// a section heading's right-click menu: folding, and what the section makes or hides
	type Item = { label: string; Icon: typeof Inbox; run: () => void };
	let menu = $state<{ name: string; anchor: Box; owner: Element } | null>(null);
	function openMenu(name: string, e: MouseEvent) {
		e.preventDefault();
		menu = { name, anchor: { left: e.clientX, top: e.clientY, right: e.clientX, bottom: e.clientY }, owner: e.currentTarget as Element };
	}
	const SECTIONS = ['Filters', 'Boards', 'Projects'];
	const menuItems = $derived.by((): Item[] => {
		if (!menu) return [];
		const name = menu.name;
		const out: Item[] = [{ label: $closed[name] ? 'Expand' : 'Collapse', Icon: $closed[name] ? ChevronsUpDown : ChevronsDownUp, run: () => toggle(name) }];
		const others = SECTIONS.filter((s) => s !== name);
		if (others.some((s) => !$closed[s])) out.push({ label: 'Collapse others', Icon: ChevronsDownUp, run: () => closed.set({ ...$closed, ...Object.fromEntries(others.map((s) => [s, true])), [name]: false }) });
		if (name === 'Filters') {
			out.push({ label: 'New filter', Icon: Plus, run: newFilter });
			out.push({ label: 'Find a Jira filter…', Icon: Search, run: onsearch });
		}
		if (name === 'Boards') {
			if (hidden.length) {
				out.push({ label: showHidden ? 'Hide the hidden list' : `Show ${hidden.length} hidden`, Icon: Eye, run: () => ((showHidden = !showHidden), closed.set({ ...$closed, Boards: false })) });
				out.push({ label: 'Show all boards', Icon: Eye, run: () => hideBoards([]) });
			}
			if (hidden.length < $boards.length) out.push({ label: 'Hide all boards', Icon: EyeOff, run: () => ((showHidden = true), hideBoards($boards.map((b) => b.id))) });
		}
		return out;
	});

	// a filter is made in Search: find the issues, then Save as filter
	const newFilter = () => (searchFor('', {}), onpick('search'));
</script>

{#snippet entry(v: View, Icon?: typeof Inbox)}
	<!-- svelte-ignore a11y_click_events_have_key_events, a11y_no_static_element_interactions -->
	<!-- Releases stays the place while one of its releases is open -->
	<div class={item(current === v.id || (v.id === RELEASES.id && current.startsWith('r-')))} role="button" tabindex="0" onclick={() => onpick(v.id)} onkeydown={(e) => e.key === 'Enter' && onpick(v.id)}>
		{#if Icon}<Icon class="size-icon shrink-0 text-text-muted" />{:else if v.id.startsWith('p-')}<span class="grid size-icon shrink-0 place-items-center"><ProjectIcon name={v.name} avatar={v.avatar} /></span>{:else if v.board}<Kanban class="size-icon shrink-0 text-text-muted" />{:else}<Filter class="size-icon shrink-0 text-text-muted" />{/if}
		<span class="flex-1 truncate">{v.name}</span>
		{#if fresh(v.id)}<span class="text-tiny font-medium text-accent tabular-nums" title="Updated since you looked">{fresh(v.id)}</span>{/if}
		{#if v.id.startsWith('f-')}
			<!-- off the favourites, not deleted: the filter may be the team's, or a board's -->
			<button class="hidden size-4 place-items-center rounded text-text-faint group-hover:grid hover:text-text pointer-coarse:grid max-md:size-8" aria-label="Remove from favourites" title="Remove from favourites (the filter stays in Jira)" onclick={(e) => (e.stopPropagation(), unfavourite(v.id).catch(fail))}><X class="size-3" /></button>
		{:else if v.board}
			{@const off = hidden.includes(v.id)}
			<button class="{off ? 'grid' : 'hidden group-hover:grid'} size-4 place-items-center rounded text-text-faint hover:text-text pointer-coarse:grid max-md:size-8" aria-label={off ? 'Show board' : 'Hide board'} title={off ? 'Show in the sidebar' : 'Hide from the sidebar'} onclick={(e) => (e.stopPropagation(), toggleBoard(v.id))}>{#if off}<Eye class="size-3" />{:else}<EyeOff class="size-3" />{/if}</button>
		{/if}
	</div>
{/snippet}

<!-- a section's heading folds it, Linear's way: the name and a small triangle -->
{#snippet section(name: string, views: readonly View[], add?: () => void)}
	<div oncontextmenu={(e) => openMenu(name, e)} role="group" aria-label={name} class="group/s mt-4 mb-0.5 flex h-6 items-center px-2 max-md:px-3 text-small font-medium text-text-faint max-md:h-8">
		<button class="flex items-center gap-1.5 rounded hover:text-text-muted" aria-expanded={!$closed[name]} onclick={() => toggle(name)}>
			{name}<Triangle class="size-1.5 fill-current transition-transform {$closed[name] ? 'rotate-90' : 'rotate-180'}" />
		</button>
		{#if add}
			<!-- shown on hover, always while the section is empty: then it is the only way to fill it -->
			<button class="ml-auto size-5 place-items-center rounded {views.length ? 'hidden group-hover/s:grid' : 'grid'} hover:bg-hover hover:text-text pointer-coarse:grid max-md:size-8" aria-label="New filter" title="New filter: search, then save" onclick={add}><Plus class="size-icon-sm" /></button>
		{/if}
	</div>
	{#if !$closed[name]}{#each views as v (v.id)}{@render entry(v)}{/each}{/if}
{/snippet}

<!-- rows keep their height and the column scrolls: a flex column would squeeze them to fit -->
<nav class="flex h-full w-full flex-col gap-px overflow-y-auto bg-sidebar *:shrink-0 px-2 pb-[calc(0.5rem+var(--page-bottom))]">
	<!-- the head stays while the views scroll under it -->
	<div class="sticky top-0 z-10 flex h-12 shrink-0 items-center gap-1 bg-sidebar [anchor-name:--sidebar-head]">
		<button class="flex h-8 min-w-0 items-center gap-2 rounded-md px-2 hover:bg-hover [anchor-name:--workspace]" popovertarget="workspace" title={$offline ? `Offline, showing the cache: ${$error}` : $error ? `Jira refused: ${$error}` : $me?.site}>
			<span class="relative grid size-5 shrink-0 place-items-center rounded-md bg-accent max-md:rounded-sm text-tiny font-semibold text-on-accent uppercase">
				{workspace[0]}
				<!-- red: no Jira, the cache only; amber: Jira answered with an error -->
				<span data-status class="absolute -right-1 -bottom-1 size-2.5 rounded-full border-2 border-sidebar {$offline ? 'bg-danger' : $error ? 'bg-warning' : 'bg-success'}"></span>
			</span>
			<span class="truncate font-medium text-text">{workspace}</span>
			<ChevronDown class="size-icon-sm shrink-0 text-text-faint" />
		</button>
		<!-- Inbox: others' comments, changes and mentions on my issues; opening it asks Jira for what's new -->
		<button class="relative ml-auto grid size-control shrink-0 place-items-center rounded-md text-text-muted hover:bg-hover hover:text-text" aria-label="Inbox" title="Inbox" popovertarget={phone.current ? undefined : 'inbox'} onclick={openInbox}>
			<Bell class="size-icon" />
			{#if $unreadInbox.length}<span class="absolute top-0.5 right-0.5 grid h-3 min-w-3 place-items-center rounded-full bg-accent px-[0.1875rem] text-[0.5rem] leading-none font-semibold text-on-accent tabular-nums ring-2 ring-sidebar" title="{$unreadInbox.length} unread">{$unreadInbox.length > 9 ? '9+' : $unreadInbox.length}</span>{/if}
		</button>
		<button class="grid size-control shrink-0 place-items-center rounded-md text-text-muted hover:bg-hover hover:text-text" aria-label="Quick find" title="Quick find (⌘K)" onclick={onsearch}><Search class="size-icon" /></button>
		<button class="grid size-control shrink-0 place-items-center rounded-md text-text-muted hover:bg-hover hover:text-text" aria-label="New issue" title="New issue (C)" onclick={onnew}><SquarePen class="size-icon" /></button>
	</div>
	{#if $me}
		<!-- under the whole header, not the bell: as wide as it is, it starts at the sidebar's edge -->
		<div bind:this={inboxEl} id="inbox" popover class="anchored flex [position-anchor:--sidebar-head] max-h-[min(36rem,calc(100vh-4rem))] w-[min(26rem,calc(100vw-1rem))] flex-col rounded-lg border bg-card p-1 text-text shadow-xl [&:not(:popover-open)]:hidden" ontoggle={(e) => (inboxOpen = e.newState === 'open')}>
			{#if inboxOpen}<InboxList selected={null} onselect={(k) => (inboxEl?.hidePopover(), onissue(k))} />{/if}
		</div>
		{#if phone.current}
			<Sheet open={inboxSheet} onclose={() => (inboxSheet = false)}>
				<InboxList selected={null} onselect={(k) => ((inboxSheet = false), onissue(k))} />
			</Sheet>
		{/if}
		<!-- a native popover: light dismiss and Esc come with it -->
		<div id="workspace" popover class="anchored w-60 [position-anchor:--workspace] rounded-lg border bg-card p-1 text-text shadow-xl">
			<div class="flex items-center gap-2 px-2 py-1.5">
				<Avatar user={$me.user} />
				<span class="min-w-0 flex-1 truncate">{$me.user.name}</span>
			</div>
			<div class="my-1 border-t"></div>
			{#each $accounts as a (a.site)}
				<button class="flex h-control w-full items-center gap-2 rounded-inner px-2 text-left hover:bg-hover" aria-current={a.site === $me.site} title={a.site} onclick={() => a.site !== $me.site && switchTo(a.site)}>
					<span class="grid size-4 shrink-0 place-items-center rounded bg-accent text-[0.625rem] font-semibold text-on-accent uppercase" aria-hidden="true">{host(a.site)[0]}</span>
					<span class="min-w-0 flex-1 truncate">{host(a.site)}</span>
					{#if a.site === $me.site}<Check class="size-icon-sm text-text-muted" />{/if}
				</button>
			{/each}
			<a class="flex h-control w-full items-center gap-2 rounded-inner px-2 text-text-muted hover:bg-hover hover:text-text" href="/login"><Plus class="size-icon-sm" />Add a Jira site</a>
			<div class="my-1 border-t"></div>
			<button class="flex h-control w-full items-center gap-2 rounded-inner px-2 text-left hover:bg-hover" onclick={onsignout}><LogOut class="size-icon-sm text-text-muted" /><span class="truncate">Sign out of {workspace}</span></button>
		</div>
	{/if}

	{#each BUILTIN as v (v.id)}{@render entry(v, ICONS[v.id])}{/each}
	{@render entry({ id: 'search', name: 'Search', jql: '' }, Search)}

	{@render section('Filters', $filters, newFilter)}
	<!-- the section's + makes one -->
	{#if !$filters.length && !$closed.Filters}<p class="flex h-control items-center px-2 text-text-faint max-md:px-3">No favourite filters</p>{/if}
	{#if $boards.length}
		{@render section('Boards', $boards.filter((b) => !hidden.includes(b.id)))}
		{#if hidden.length && !$closed.Boards}
			<button class="flex h-control items-center px-2 text-text-faint hover:text-text-muted max-md:px-3" aria-expanded={showHidden} onclick={() => (showHidden = !showHidden)}>{showHidden ? 'Hide' : 'Show'} {hidden.length} hidden</button>
			{#if showHidden}{#each $boards.filter((b) => hidden.includes(b.id)) as v (v.id)}<div class="opacity-60">{@render entry(v)}</div>{/each}{/if}
		{/if}
	{/if}
	{#if $projects.length}{@render section('Projects', $projects)}{/if}
	<!-- one row for them all, under the sections: the page lists the releases, each opens as its issues -->
	{#if $releases.length}<div class="mt-4">{@render entry(RELEASES, Rocket)}</div>{/if}
</nav>

{#if menu}
	<Picker anchor={menu.anchor} owner={menu.owner} options={menuItems.map((a) => ({ id: a.label, label: a.label, value: a }))} placeholder="{menu.name}…" onpick={(a: Item) => ((menu = null), a.run())} onclose={() => (menu = null)}>
		{#snippet icon(a: Item)}<a.Icon class="size-3.5 text-text-muted" />{/snippet}
	</Picker>
{/if}
