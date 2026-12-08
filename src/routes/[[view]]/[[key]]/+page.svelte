<script lang="ts">
	import Menu from '@lucide/svelte/icons/menu';
	import ListFilter from '@lucide/svelte/icons/list-filter';
	import RefreshCw from '@lucide/svelte/icons/refresh-cw';
	import Search from '@lucide/svelte/icons/search';
	import SlidersHorizontal from '@lucide/svelte/icons/sliders-horizontal';
	import Tag from '@lucide/svelte/icons/tag';
	import X from '@lucide/svelte/icons/x';
	import Columns3 from '@lucide/svelte/icons/columns-3';
	import List from '@lucide/svelte/icons/list';
	import Users from '@lucide/svelte/icons/users';
	import { goto } from '$app/navigation';
	import { page } from '$app/state';
	import Avatar from '#lib/components/Avatar.svelte';
	import CommandPalette, { type Action } from '#lib/components/CommandPalette.svelte';
	import CreateIssue from '#lib/components/CreateIssue.svelte';
	import IssueBoard from '#lib/components/IssueBoard.svelte';
	import IssueList from '#lib/components/IssueList.svelte';
	import JiraIcon from '#lib/components/JiraIcon.svelte';
	import Picker from '#lib/components/Picker.svelte';
	import Sidebar from '#lib/components/Sidebar.svelte';
	import StatusIcon from '#lib/components/StatusIcon.svelte';
	import { columns, group, type Grouping, type Ordering } from '#lib/board.ts';
	import { people, UNASSIGNED } from '#lib/people.ts';
	import type { Issue, Transition, User } from '#lib/jira.ts';
	import { boards, BUILTIN, custom, error, flush, issues, listed, lists, load, look, me, notice as told, open, projects, queue, ready, saveViews, seen, signOut as dropSession, sync, syncing, transition, unread, viewFor, views, warm } from '#lib/store.ts';
	import { dismissOn, place, recall, remember, type Box } from '#lib/ui.ts';

	const view = $derived(viewFor(page.params.view ?? 'mine', $views, $projects, $boards));
	/** The issue open in the main panel. */
	const key = $derived(page.params.key ?? null);
	const current = $derived(key ? $issues[key] : undefined);
	const busy = $derived($syncing.includes(view.id));
	const all = $derived(listed($issues, $lists, view.id));

	// whose issues a view shows, per view: by default only mine, except in the built-in views, which are about me already
	// (Reported by me would hide what I filed for others). Empty: everyone
	let chosenByView = $state<Record<string, string[]>>(recall('people', {}));
	const chosen = $derived(chosenByView[view.id] ?? (BUILTIN.some((v) => v.id === view.id) || !$me ? [] : [$me.user.id]));
	const persons = $derived(people(all, $me?.user.id));
	function choose(ids: string[]) {
		chosenByView[view.id] = ids;
		remember('people', chosenByView);
	}
	// the rest of Filter, per view: `s:<status>`, `t:<type>`, `l:<label>`; any of a kind, all kinds
	let facetsByView = $state<Record<string, string[]>>(recall('facets', {}));
	const facets = $derived(facetsByView[view.id] ?? []);
	function toggleFacet(f: string) {
		facetsByView[view.id] = facets.includes(f) ? facets.filter((x) => x !== f) : [...facets, f];
		remember('facets', facetsByView);
	}
	const facetOf = (i: Issue) => [`s:${i.status.name}`, `t:${i.type}`, ...i.labels.map((l) => `l:${l}`)];
	const matches = (i: Issue) => {
		const has = new Set(facetOf(i));
		return ['s:', 't:', 'l:'].every((k) => !facets.some((f) => f.startsWith(k)) || facets.some((f) => f.startsWith(k) && has.has(f)));
	};
	const filterCount = $derived(chosen.length + facets.length);

	let query = $state('');
	const shown = $derived.by(() => {
		const q = query.trim().toLowerCase();
		return all.filter(
			(i) =>
				(!chosen.length || chosen.includes(i.assignee?.id ?? UNASSIGNED)) &&
				matches(i) &&
				(!q || i.key.toLowerCase().includes(q) || i.summary.toLowerCase().includes(q) || i.assignee?.name.toLowerCase().includes(q))
		);
	});

	// Display, per view: list or board, grouping, order, what a row or card shows
	type Display = { mode?: 'list' | 'board'; group?: Grouping; order?: Ordering; show?: string[] };
	const PROPS = ['priority', 'key', 'type', 'labels', 'status', 'assignee', 'updated'] as const;
	let displays = $state<Record<string, Display>>(recall('display', {}));
	// the list/board choice used to live on its own
	const oldModes = recall<Record<string, 'list' | 'board'>>('modes', {});
	const display = $derived(displays[view.id] ?? {});
	const mode = $derived(display.mode ?? oldModes[view.id] ?? (view.board ? 'board' : 'list'));
	const show = $derived(display.show ?? PROPS.filter((p) => p !== 'type'));
	const groups = $derived(group(shown, display.group ?? 'cat', display.order ?? 'jira'));
	// the rows in the order on screen: J/K step through them
	const order = $derived(mode === 'list' ? groups.flatMap((g) => g.issues) : columns(shown, [], view.board?.columns).flatMap((c) => c.issues));
	function setDisplay(d: Display) {
		displays[view.id] = { ...display, ...d };
		remember('display', displays);
	}
	const setMode = (m: 'list' | 'board') => setDisplay({ mode: m });
	let newName = $state('');
	/** Saves the view as it is now (its JQL, filter and display) as a custom view, and goes there. */
	function saveAs() {
		const v = { id: `v-${Date.now().toString(36)}`, name: newName.trim(), jql: view.jql, custom: true };
		saveViews([...$custom, v]);
		chosenByView[v.id] = chosen;
		facetsByView[v.id] = facets;
		displays[v.id] = { ...display, mode };
		remember('people', chosenByView);
		remember('facets', facetsByView);
		remember('display', displays);
		newName = '';
		displayMenu = null;
		go(v.id, null);
	}
	const firstLoad = $derived(!$lists[view.id]);

	const media = matchMedia('(max-width: 767px)');
	let narrow = $state(media.matches);
	media.addEventListener('change', (e) => (narrow = e.matches));
	let drawer = $state(false);

	let notice = $state<{ text: string; ok?: boolean } | null>(null);
	let noticeTimer: ReturnType<typeof setTimeout>;
	function say(text: string, ok = false) {
		notice = { text, ok };
		clearTimeout(noticeTimer);
		noticeTimer = setTimeout(() => (notice = null), ok ? 2000 : 6000);
	}
	const report = (e: unknown) => say((e as Error).message);
	// what the store has to say on its own: a queued change Jira refused once it was back
	$effect(() => {
		if (!$told) return;
		say($told);
		told.set('');
	});

	// the highlighted row (J/K in the list) and the quick look beside the list (Space)
	let cursor = $state<string | null>(null);
	let peek = $state<string | null>(null);
	const peeked = $derived(peek && !key ? $issues[peek] : undefined);
	/** The issue the keys and the palette act on. */
	const target = $derived(current ?? peeked ?? (cursor ? $issues[cursor] : undefined));

	let picker = $state<{ anchor: Box; owner: Element; issue: Issue } | null>(null);
	/** Opens the transitions for `issue` under `el`; they arrive with the issue, so a row's first click fetches it. */
	function pickStatus(el: Element, issue: Issue) {
		if (picker?.owner === el) return void (picker = null);
		picker = { anchor: el.getBoundingClientRect(), owner: el, issue };
		if (!issue.transitions) open(issue.key);
	}
	/** S: the status picker of the target, under its status button or row. */
	function statusOf(issue: Issue) {
		const el = document.querySelector('[data-status-button]') ?? document.querySelector(`[data-key="${CSS.escape(issue.key)}"] [data-status]`) ?? document.querySelector('main h1');
		if (el) pickStatus(el, issue);
	}
	const link = (k: string) => `${$me?.site}/browse/${k}`;
	function copyLink(k: string) {
		navigator.clipboard.writeText(link(k)).then(() => say(`Copied ${link(k)}`, true), report);
	}

	let filterPicker = $state<{ anchor: Box; owner: Element } | null>(null);
	let displayMenu = $state<{ anchor: Box; owner: Element } | null>(null);
	let displayEl = $state<HTMLDivElement>();
	let displayAt = $state({ x: -9999, y: 0 });
	$effect(() => {
		if (!displayEl || !displayMenu) return;
		displayAt = place(displayMenu.anchor, displayEl.offsetWidth, displayEl.offsetHeight, innerWidth, innerHeight);
		return dismissOn(() => [displayEl, displayMenu?.owner], () => (displayMenu = null));
	});
	const toggleFrom = (cur: { owner: Element } | null, e: MouseEvent) => (cur?.owner === e.currentTarget ? null : { anchor: (e.currentTarget as Element).getBoundingClientRect(), owner: e.currentTarget as Element });

	let palette = $state(false);
	let creating = $state(false);
	/** A property's editor on the issue in front (open or looked at): its value there is the button. */
	const editProp = (id: string) => document.querySelector<HTMLElement>(`[data-edit="${id}"]`)?.click();
	const actions = $derived.by((): Action[] => {
		const t = target;
		const out: Action[] = [];
		if (t) {
			out.push(
				{ id: 'status', label: `Change status of ${t.key}…`, hint: 'S', run: () => setTimeout(() => statusOf(t)) },
				{ id: 'copy', label: `Copy link to ${t.key}`, hint: '⌘.', run: () => copyLink(t.key) },
				{ id: 'jira', label: `Open ${t.key} in Jira`, hint: 'O', run: () => window.open(link(t.key), '_blank') }
			);
			if (key || peek)
				out.push(
					{ id: 'assign', label: `Assign ${t.key}…`, hint: 'A', run: () => setTimeout(() => editProp('assignee')) },
					{ id: 'priority', label: `Change priority of ${t.key}…`, hint: 'P', run: () => setTimeout(() => editProp('priority')) },
					{ id: 'labels', label: `Change labels of ${t.key}…`, hint: 'L', run: () => setTimeout(() => editProp('labels')) }
				);
		}
		out.push({ id: 'new', label: 'New issue…', hint: 'C', run: () => (creating = true) });
		out.push(
			{ id: 'list', label: 'Show as list', hint: 'G L', run: () => setMode('list') },
			{ id: 'board', label: 'Show as board', hint: 'G B', run: () => setMode('board') },
			{ id: 'sync', label: 'Sync now', run: () => sync(view, true) }
		);
		return out;
	});

	// cache first, Jira behind it: on load, on opening a view or an issue, on coming back to the tab, and every minute
	$effect(() => {
		if (!$ready) load();
		else if (!$me) goto('/login');
		else sync(view).then(warm);
	});
	// signed in or not, not who: a refreshed `me` (new avatar) mustn't refetch the open issue
	const signedIn = $derived(!!$me);
	// what is on screen is read: the open issue or the quick look, as of its latest update
	$effect(() => {
		const i = current ?? peeked;
		if (i?.description !== undefined) look(i);
	});
	$effect(() => {
		if (signedIn && key) open(key);
	});
	$effect(() => {
		if (signedIn && peek && !key) open(peek);
	});
	// the next and previous issues load while this one is read, so J/K open them at once; after a pause, not on every
	// step of a held J
	$effect(() => {
		const at = key ?? peek ?? cursor;
		if (!signedIn || !at) return;
		const t = setTimeout(() => {
			for (const k of [step(1), step(-1)]) if (k && k !== at && $issues[k]?.description === undefined) open(k);
		}, 400);
		return () => clearTimeout(t);
	});
	$effect(() => {
		const tick = setInterval(() => document.visibilityState === 'visible' && sync(view, true), 60_000);
		return () => clearInterval(tick);
	});

	// a new view is a new history entry; opening or closing an issue replaces it
	const go = (viewId: string, issue: string | null) => goto(`/${viewId}${issue ? `/${issue}` : ''}`, { replace: viewId === view.id, reset: false });
	function openIssue(k: string) {
		peek = null;
		cursor = k;
		go(view.id, k);
	}
	function back() {
		if (key) cursor = key;
		go(view.id, null);
		// the row comes back with the list, then scrolls into view
		requestAnimationFrame(() => cursor && document.querySelector(`[data-key="${CSS.escape(cursor)}"]`)?.scrollIntoView({ block: 'nearest' }));
	}
	const at = $derived(key ? order.findIndex((i) => i.key === key) : -1);
	const step = (by: number) => {
		const from = key ?? peek ?? cursor;
		// the rows on screen when the list is (a folded group's are not), else the list's order
		const dom = [...document.querySelectorAll<HTMLElement>('main [data-key]')].map((el) => el.dataset.key!);
		const keys = dom.length ? dom : order.map((i) => i.key);
		const i = from ? keys.indexOf(from) : -1;
		return i === -1 ? keys[by > 0 ? 0 : keys.length - 1] : keys[Math.min(keys.length - 1, Math.max(0, i + by))];
	};

	let gAt = 0;
	/**
	 * Linear's keys. ⌘K the palette, ⌘. copies the issue's link. In the list J/K (↓/↑) move the highlight, Enter opens,
	 * Space looks; on an open issue J/K go to the next and previous, Esc back. S status, A assignee, P priority, L labels
	 * (on the issue in front), O Jira, C a new issue, G L / G B list or board, 1/2 too, / the search.
	 */
	function keydown(e: KeyboardEvent) {
		const t = e.target as HTMLElement;
		const typing = t.matches('input, textarea, select') || t.isContentEditable;
		if ((e.metaKey || e.ctrlKey) && e.key === 'k' && !palette) {
			e.preventDefault();
			picker = filterPicker = displayMenu = null;
			palette = true;
			return;
		}
		if ((e.metaKey || e.ctrlKey) && e.key === '.' && target && !typing) {
			e.preventDefault();
			copyLink(target.key);
			return;
		}
		if (e.key === 'Escape' && displayMenu) return void (displayMenu = null);
		if (e.metaKey || e.ctrlKey || e.altKey || typing || document.querySelector('[role=dialog], dialog[open]')) return;
		const k = e.key.toLowerCase();
		if (Date.now() - gAt < 1000 && (k === 'l' || k === 'b')) {
			gAt = 0;
			setMode(k === 'l' ? 'list' : 'board');
		} else if (k === 'g') gAt = Date.now();
		else if (e.key === '1' || e.key === '2') setMode(e.key === '1' ? 'list' : 'board');
		else if (e.key === '/') {
			e.preventDefault();
			document.querySelector<HTMLInputElement>('input[type=search]')?.focus();
		} else if (e.key === 'Escape') {
			if (key) back();
			else if (peek) peek = null;
		} else if (k === 's' && target) {
			e.preventDefault();
			statusOf(target);
		} else if (k === 'o' && target) window.open(link(target.key), '_blank');
		else if (k === 'c') {
			e.preventDefault();
			creating = true;
		} else if ((k === 'a' || k === 'p' || k === 'l') && (key || peek)) {
			e.preventDefault();
			editProp(k === 'a' ? 'assignee' : k === 'p' ? 'priority' : 'labels');
		}
		else if (e.key === 'Enter' && !key && (peek ?? cursor)) openIssue((peek ?? cursor)!);
		else if (e.key === ' ' && !key && (peek ?? cursor)) {
			e.preventDefault();
			peek = peek ? null : cursor;
		} else if (k === 'j' || k === 'k' || e.key === 'ArrowDown' || e.key === 'ArrowUp') {
			e.preventDefault();
			const next = step(k === 'j' || e.key === 'ArrowDown' ? 1 : -1);
			if (!next) return;
			cursor = next;
			if (key) go(view.id, next);
			else {
				if (peek) peek = next;
				document.querySelector(`[data-key="${CSS.escape(next)}"]`)?.scrollIntoView({ block: 'nearest' });
			}
		}
	}

	async function signOut() {
		await dropSession();
		goto('/login');
	}
</script>

<svelte:window onkeydown={keydown} onfocus={() => sync(view)} ononline={() => flush().then(() => sync(view, true))} />

{#snippet skeletonRows()}
	<div class="flex flex-1 flex-col gap-3 bg-sidebar p-3" aria-label="Loading">
		<div class="flex animate-pulse flex-col overflow-hidden rounded-xl border bg-card">
			{#each { length: 8 }, n (n)}
				<div class="flex h-9 items-center gap-3 px-3 {n ? 'border-t' : ''}">
					<span class="size-3.5 rounded-full bg-hover"></span>
					<span class="h-3 w-16 rounded bg-hover"></span>
					<span class="h-3 rounded bg-hover" style:width="{[48, 36, 56, 30][n % 4]}%"></span>
					<span class="ml-auto size-5 rounded-full bg-hover"></span>
				</div>
			{/each}
		</div>
	</div>
{/snippet}

{#if $ready && $me}
	<div class="flex h-full bg-sidebar">
		{#if !narrow || drawer}
			<!-- narrow screens: the sidebar slides over the page -->
			{#if narrow}<button class="fixed inset-0 z-20 bg-black/40" aria-label="Close menu" onclick={() => (drawer = false)}></button>{/if}
			<div class="shrink-0 {narrow ? 'fixed inset-y-0 left-0 z-30 w-72 shadow-2xl' : 'w-56'}">
				<Sidebar current={view.id} onpick={(id) => ((drawer = false), (peek = null), go(id, null))} onsearch={() => ((drawer = false), (palette = true))} onsignout={signOut} />
			</div>
		{/if}

		<!-- the page sits inset on the sidebar's background, as in Linear -->
		<div class="flex min-w-0 flex-1 overflow-hidden bg-surface {narrow ? '' : 'my-2 mr-2 rounded-lg border'}">
			<main class="flex min-w-0 flex-1 flex-col">
				{#if key}
					<!-- an issue takes the whole panel -->
					{#if current}
						{#key current.key}
							<!-- Tiptap is loaded with the first issue opened, not with the list -->
							{#await import('#lib/components/IssueDetail.svelte') then { default: IssueDetail }}
								<IssueDetail
									issue={current}
									full
									nav={at === -1 ? undefined : { index: at, total: order.length, prev: at > 0 ? () => go(view.id, order[at - 1].key) : undefined, next: at < order.length - 1 ? () => go(view.id, order[at + 1].key) : undefined }}
									onclose={back}
									onopen={openIssue}
									onstatus={pickStatus}
									onerror={report}
								/>
							{/await}
						{/key}
					{:else}
						<div class="flex h-11 shrink-0 items-center border-b px-4 text-text-muted tabular-nums">{key}</div>
						<div class="mx-auto flex w-full max-w-[46rem] animate-pulse flex-col gap-3 p-10" aria-label="Loading {key}">
							<div class="h-6 w-2/3 rounded bg-hover"></div>
							{#each [92, 80, 86, 54] as w (w)}<div class="h-3 rounded bg-hover" style:width="{w}%"></div>{/each}
						</div>
					{/if}
				{:else}
					<header class="flex h-11 shrink-0 items-center gap-2 border-b px-3">
						{#if narrow}<button class="grid size-8 place-items-center rounded-md text-text-faint hover:bg-hover hover:text-text" aria-label="Menu" onclick={() => (drawer = true)}><Menu class="size-4" /></button>{/if}
						<!-- the name gets the width; everything right of it stays small -->
						<h1 class="min-w-0 truncate font-medium text-text" title={view.jql}>{view.name}</h1>
						<span class="shrink-0 text-[12px] text-text-faint tabular-nums">{shown.length}</span>
						<button
							class="grid size-6 shrink-0 place-items-center rounded-md text-text-faint hover:bg-hover hover:text-text"
							aria-label="Sync"
							title={$error ? `Offline, showing the cache: ${$error}` : $lists[view.id] ? `Synced ${new Date($lists[view.id].at).toLocaleTimeString()}` : 'Sync'}
							onclick={() => sync(view, true)}
						>
							{#if busy}<RefreshCw class="size-3 animate-spin" />{:else}<span class="size-1.5 rounded-full {$error ? 'bg-warning' : 'bg-success/70'}"></span>{/if}
						</button>
						{#if $queue.length}
							<!-- changes made with no Jira to tell: sent when it answers -->
							<button class="flex h-6 shrink-0 items-center gap-1.5 rounded-md px-1.5 text-[12px] text-warning hover:bg-hover" title={`Not sent yet, will be when Jira answers:\n${$queue.map((w) => `${w.label} (${w.key})`).join('\n')}`} onclick={() => flush()}>
								{$queue.length} unsent
							</button>
						{/if}
						<span class="flex-1"></span>
						<!-- the search folds to an icon until it is used -->
						<label class="group flex h-7 w-7 shrink-0 items-center gap-1.5 rounded-md px-2 text-text-faint transition-[width] focus-within:w-44 focus-within:border focus-within:bg-card has-[input:not(:placeholder-shown)]:w-44 has-[input:not(:placeholder-shown)]:border hover:bg-hover max-md:focus-within:w-36" title="Search (/)">
							<Search class="size-3.5 shrink-0" />
							<input class="h-full w-0 min-w-0 flex-1 bg-transparent text-text outline-none placeholder:text-text-faint" type="search" placeholder="Filter key, title…" bind:value={query} />
						</label>
						<button
							class="flex h-7 shrink-0 items-center gap-1.5 rounded-md border px-2 text-[12px] {filterCount ? 'border-accent/40 bg-accent-tint text-text' : 'text-text-muted hover:bg-hover hover:text-text'}"
							aria-label="Filter"
							title="Filter: people, status, type, labels"
							onclick={(e) => (filterPicker = toggleFrom(filterPicker, e))}
						>
							{#if chosen.length}
								<span class="flex -space-x-1.5">
									{#each chosen.slice(0, 3) as id (id)}<Avatar user={persons.find((p) => p.id === id)?.user ?? (id === $me?.user.id ? $me.user : null)} class="size-4 text-[7px] ring-2 ring-surface" />{/each}
								</span>
							{:else}<ListFilter class="size-3.5" />{/if}
							<span class="max-sm:hidden">{chosen.length === 1 && chosen[0] === $me?.user.id && !facets.length ? 'Me' : 'Filter'}</span>
							{#if filterCount && !(chosen.length === 1 && chosen[0] === $me?.user.id && !facets.length)}<span class="tabular-nums">{filterCount}</span>{/if}
						</button>
						<button class="flex h-7 shrink-0 items-center gap-1.5 rounded-md border px-2 text-[12px] text-text-muted hover:bg-hover hover:text-text" aria-label="Display" title="Display" onclick={(e) => (displayMenu = toggleFrom(displayMenu, e))}>
							<SlidersHorizontal class="size-3.5" /><span class="max-sm:hidden">Display</span>
						</button>
					</header>
					{#if firstLoad && !shown.length}
						{#if busy || !$error}{@render skeletonRows()}{:else}<p class="p-6 text-text-faint">{$error}</p>{/if}
					{:else if !shown.length}
						<div class="flex flex-col items-start gap-2 p-6 text-text-faint">
							<p>{query ? 'No matches' : all.length ? `None of the ${all.length} issues match the filter` : 'No issues'}</p>
							{#if filterCount && all.length}<button class="h-7 rounded-md border px-2 text-text-muted hover:bg-hover hover:text-text" onclick={() => (choose([]), (facetsByView[view.id] = []), remember('facets', facetsByView))}>Clear filter</button>{/if}
						</div>
					{:else if mode === 'board'}
						<IssueBoard issues={shown} {show} unread={(i) => unread($seen, i)} config={view.board?.columns} selected={peek ?? cursor} onselect={openIssue} onerror={report} />
					{:else}
						<IssueList {groups} {show} unread={(i) => unread($seen, i)} selected={peek ?? cursor} onselect={openIssue} onstatus={pickStatus} />
					{/if}
				{/if}
			</main>

			{#if peeked}
				<!-- Space: a quick look beside the list -->
				<div class="flex {narrow ? 'fixed inset-0 z-10 w-full' : 'w-[460px] shrink-0 border-l'}">
					{#key peeked.key}
						{#await import('#lib/components/IssueDetail.svelte') then { default: IssueDetail }}
							<IssueDetail issue={peeked} onclose={() => (peek = null)} onopen={openIssue} onstatus={pickStatus} onerror={report} />
						{/await}
					{/key}
				</div>
			{/if}
		</div>
	</div>

	{#if picker}
		{@const issue = $issues[picker.issue.key] ?? picker.issue}
		<Picker
			anchor={picker.anchor}
			owner={picker.owner}
			options={(issue.transitions ?? []).map((t) => ({ id: t.id, label: t.name === t.to.name ? t.name : `${t.name} → ${t.to.name}`, value: t }))}
			placeholder={issue.transitions ? 'Move to…' : 'Loading transitions…'}
			onpick={(t: Transition) => transition(issue.key, t).catch(report)}
			onclose={() => (picker = null)}
		>
			{#snippet icon(t: Transition)}<StatusIcon cat={t.to.cat} name={t.to.name} />{/snippet}
		</Picker>
	{/if}

	{#if filterPicker}
		{@const statuses = [...new Map(all.map((i) => [i.status.name, i.status])).values()]}
		{@const types = [...new Map(all.map((i) => [i.type, i.typeIcon])).entries()]}
		{@const labels = [...new Set(all.flatMap((i) => i.labels))].sort()}
		<!-- one searchable list for every kind: "Ann", "In Review", "Bug", "frontend" -->
		<Picker
			anchor={filterPicker.anchor}
			owner={filterPicker.owner}
			multi
			options={[
				{ id: '*', label: 'Everyone, no filter', value: { kind: 'clear' } as F },
				...persons.map((p) => ({ id: `p:${p.id}`, label: `${p.user?.name ?? 'Unassigned'}${p.id === $me?.user.id ? ' (me)' : ''} · ${p.count}`, value: { kind: 'person', id: p.id, user: p.user } as F })),
				...statuses.map((s) => ({ id: `s:${s.name}`, label: s.name, value: { kind: 'facet', id: `s:${s.name}`, cat: s.cat } as F })),
				...types.map(([t, icon]) => ({ id: `t:${t}`, label: t, value: { kind: 'facet', id: `t:${t}`, icon } as F })),
				...labels.map((l) => ({ id: `l:${l}`, label: l, value: { kind: 'facet', id: `l:${l}` } as F }))
			]}
			current={filterCount ? [...chosen.map((id) => `p:${id}`), ...facets] : ['*']}
			placeholder="Filter by person, status, type, label…"
			onpick={(f: F) => {
				if (f.kind === 'clear') {
					choose([]);
					facetsByView[view.id] = [];
					remember('facets', facetsByView);
				} else if (f.kind === 'person') choose(chosen.includes(f.id) ? chosen.filter((id) => id !== f.id) : [...chosen, f.id]);
				else toggleFacet(f.id);
			}}
			onclose={() => (filterPicker = null)}
		>
			{#snippet icon(f: F)}
				{#if f.kind === 'person'}<Avatar user={f.user} />{:else if f.kind === 'clear'}<Users class="size-4 text-text-muted" />{:else if f.cat}<StatusIcon cat={f.cat} />{:else if f.id.startsWith('t:')}<span class="grid size-4 place-items-center"><JiraIcon url={f.icon} title="" /></span>{:else}<Tag class="size-3.5 text-text-muted" />{/if}
			{/snippet}
		</Picker>
	{/if}

	{#if displayMenu}
		{@const seg = 'flex h-7 flex-1 items-center justify-center gap-1.5 rounded-md text-[12px]'}
		<div bind:this={displayEl} class="fixed z-40 flex w-72 flex-col gap-3 rounded-lg border bg-card p-3 text-text shadow-xl" style:left="{displayAt.x}px" style:top="{displayAt.y}px" role="dialog" aria-label="Display">
			<div class="flex gap-1 rounded-lg border p-0.5">
				{#each [{ m: 'list', label: 'List', Icon: List }, { m: 'board', label: 'Board', Icon: Columns3 }] as const as { m, label, Icon } (m)}
					<button class="{seg} {mode === m ? 'bg-selected text-text' : 'text-text-muted hover:text-text'}" aria-pressed={mode === m} title="{label} (G {m[0].toUpperCase()})" onclick={() => setMode(m)}><Icon class="size-3.5" />{label}</button>
				{/each}
			</div>
			{#if mode === 'list'}
				<label class="flex items-center justify-between gap-2 text-text-muted">
					Grouping
					<select class="h-7 rounded-md border bg-card px-1.5 text-text" value={display.group ?? 'cat'} onchange={(e) => setDisplay({ group: e.currentTarget.value as Grouping })}>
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
				<select class="h-7 rounded-md border bg-card px-1.5 text-text" value={display.order ?? 'jira'} onchange={(e) => setDisplay({ order: e.currentTarget.value as Ordering })}>
					<option value="jira">As Jira orders</option>
					<option value="updated">Last updated</option>
					<option value="created">Last created</option>
					<option value="key">Key</option>
				</select>
			</label>
			<div class="flex flex-col gap-1.5 border-t pt-3">
				<span class="text-[12px] text-text-muted">Properties</span>
				<div class="flex flex-wrap gap-1">
					{#each PROPS as p (p)}
						<button
							class="h-6 rounded-md border px-2 text-[12px] capitalize {show.includes(p) ? 'border-accent/40 bg-accent-tint text-text' : 'text-text-muted hover:bg-hover'}"
							aria-pressed={show.includes(p)}
							onclick={() => setDisplay({ show: show.includes(p) ? show.filter((x) => x !== p) : [...show, p] })}>{p}</button
						>
					{/each}
				</div>
			</div>
			<!-- this view with its filter and display, under a name of its own in the sidebar -->
			<form class="flex gap-1.5 border-t pt-3" onsubmit={(e) => (e.preventDefault(), saveAs())}>
				<input class="h-7 min-w-0 flex-1 rounded-md border bg-card px-2 outline-none placeholder:text-text-faint focus:border-accent" placeholder="Save as view…" bind:value={newName} />
				<button class="h-7 rounded-md border px-2 text-[12px] text-text-muted hover:bg-hover hover:text-text disabled:opacity-50" disabled={!newName.trim()}>Save</button>
			</form>
		</div>
	{/if}

	{#if creating}
		<CreateIssue
			project={view.id.startsWith('p-') ? view.id.slice(2) : target?.project.key}
			onclose={() => (creating = false)}
			oncreated={(k) => {
				sync(view, true);
				openIssue(k);
			}}
		/>
	{/if}

	{#if palette}
		<CommandPalette {actions} recent={Object.keys($seen).reverse()} onissue={openIssue} onview={(id) => ((peek = null), go(id, null))} onclose={() => (palette = false)} />
	{/if}

	{#if notice}
		<div class="fixed bottom-4 left-4 z-50 flex max-w-[min(28rem,calc(100vw-2rem))] items-start gap-2 rounded-lg border bg-card px-3 py-2 text-[12px] shadow-xl" role={notice.ok ? 'status' : 'alert'}>
			<span class="mt-1 size-1.5 shrink-0 rounded-full {notice.ok ? 'bg-success' : 'bg-danger'}"></span>
			<span class="min-w-0 flex-1 break-words text-text select-text">{notice.text}</span>
			<button class="grid size-5 place-items-center rounded text-text-faint hover:bg-hover hover:text-text" aria-label="Dismiss" onclick={() => (notice = null)}><X class="size-3.5" /></button>
		</div>
	{/if}
{/if}

<script lang="ts" module>
	import type { Cat } from '#lib/jira.ts';
	/** A Filter entry: clear all, a person, or a status, type or label. */
	type F = { kind: 'clear' } | { kind: 'person'; id: string; user: User | null } | { kind: 'facet'; id: string; cat?: Cat; icon?: string };
</script>
