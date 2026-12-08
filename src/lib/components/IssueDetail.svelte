<script lang="ts">
	import ArrowLeft from '@lucide/svelte/icons/arrow-left';
	import ChevronDown from '@lucide/svelte/icons/chevron-down';
	import ChevronUp from '@lucide/svelte/icons/chevron-up';
	import ExternalLink from '@lucide/svelte/icons/external-link';
	import FileIcon from '@lucide/svelte/icons/file';
	import Film from '@lucide/svelte/icons/film';
	import Maximize2 from '@lucide/svelte/icons/maximize-2';
	import X from '@lucide/svelte/icons/x';
	import { toAdf, toPm, type Adf, type Pm } from '#lib/adf.ts';
	import Editor, { html } from '#lib/editor/Editor.svelte';
	import { fileUrl } from '#lib/editor/schema.ts';
	import { arrange, quiet, sig, type Row } from '#lib/fields.ts';
	import { wiki } from '#lib/wiki.ts';
	import type { Attachment, Change, Comment, Issue, Item, Ref, Rich } from '#lib/jira.ts';
	import { comment, describe, fieldMeta, findPeople, me, metaKey, rename } from '#lib/store.ts';
	import { ago, day } from '#lib/ui.ts';
	import Avatar from './Avatar.svelte';
	import JiraIcon from './JiraIcon.svelte';
	import ProjectIcon from './ProjectIcon.svelte';
	import StatusIcon from './StatusIcon.svelte';

	let {
		issue,
		full = false,
		nav,
		onclose,
		onopen,
		onstatus,
		onerror
	}: {
		issue: Issue;
		/** The main panel's issue (Esc goes back); else the quick look beside the list. */
		full?: boolean;
		/** Where it is in the list, for J/K. */
		nav?: { index: number; total: number; prev?: () => void; next?: () => void };
		onclose: () => void;
		/** Opens another issue in full: a parent, subtask, link. */
		onopen: (key: string) => void;
		onstatus: (el: Element, issue: Issue) => void;
		onerror: (e: unknown) => void;
	} = $props();

	const site = $derived($me?.site ?? '');
	// Cloud's text is ADF, edited in Tiptap; Server/DC's is wiki markup, shown and typed as plain text
	const rich = $derived($me?.kind === 'cloud');
	const description = $derived(rich && issue.description !== undefined ? toPm(issue.description as Adf | null, issue.attachments) : null);
	// Cloud's files through the proxy; Server/DC's only open with the browser signed in to Jira
	const url = (a: Attachment) => (rich ? fileUrl(a) : `${site}/secure/attachment/${a.id}/${encodeURIComponent(a.name)}`);
	const size = (n: number) => (n < 1e6 ? `${Math.max(1, Math.round(n / 1e3))} KB` : `${(n / 1e6).toFixed(1)} MB`);

	// the properties shown above the fields, as fields would read them: a twin field (same name, same value) stays out
	const own = $derived({
		Status: sig([{ text: issue.status.name }]),
		Priority: sig(issue.priority ? [{ text: issue.priority }] : []),
		Assignee: sig(issue.assignee ? [{ user: issue.assignee }] : []),
		Reporter: sig(issue.reporter ? [{ user: issue.reporter }] : []),
		Type: sig([{ text: issue.type }]),
		Labels: sig(issue.labels.map((text) => ({ text })))
	});
	const meta = $derived($fieldMeta[metaKey(issue)]);
	const fields = $derived(arrange(issue.props, meta, own, issue.status.cat));
	let showMore = $state(false);
	const loaded = $derived(issue.description !== undefined);

	// comments and changes in one stream, oldest first, as Linear's activity
	type Entry = { at: string; comment?: Comment; change?: Change };
	const activity = $derived(
		[...(issue.comments ?? []).map((c) => ({ at: c.created, comment: c })), ...(issue.history ?? []).map((h) => ({ at: h.created, change: h }))].sort((a: Entry, b: Entry) =>
			a.at.localeCompare(b.at)
		) as Entry[]
	);
	const done = $derived(issue.subtasks?.filter((s) => s.status.cat === 'done').length ?? 0);
	// links by how they relate: "blocks", "is blocked by", "relates to"
	const links = $derived(Object.entries(Object.groupBy(issue.links ?? [], (l) => l.label)));

	let draft = $state('');
	let doc = $state<Pm>();
	// a refused comment's document, put back into the composer
	let back = $state<Pm>({ type: 'doc', content: [{ type: 'paragraph' }] });
	// remounts the composer's editor empty after sending
	let sent = $state(0);

	function send() {
		const body: Rich = rich ? (doc ? toAdf(doc) : null) : draft.trim();
		if (!body) return;
		const kept = { draft, doc };
		draft = '';
		back = { type: 'doc', content: [{ type: 'paragraph' }] };
		sent++;
		comment(issue.key, body).catch((e) => {
			draft = kept.draft;
			if (kept.doc) back = kept.doc;
			sent++;
			onerror(e);
		});
	}
	const text = (r: Rich) => (typeof r === 'string' ? r : '');
	// a date field's value is a day; a datetime's has a time too
	const when = (at: string) => (at.length <= 10 ? new Date(`${at}T00:00`).toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric' }) : day(at));
</script>

{#snippet prop(label: string)}
	<dt class="flex min-h-8 items-center truncate text-[12px] text-text-muted" title={label}>{label}</dt>
{/snippet}

<!-- one value of any field, by what it is -->
{#snippet item(i: Item, many: boolean)}
	{#if i.user}
		<span class="flex min-w-0 items-center gap-1.5"><Avatar user={i.user} /><span class="truncate">{i.user.name}</span></span>
	{:else if i.key}
		<button class="truncate text-accent hover:underline" onclick={() => onopen(i.key!)}>{i.key}</button>
	{:else if i.at}
		<span title={new Date(i.at).toLocaleString()}>{when(i.at)}</span>
	{:else if i.href}
		<a class="line-clamp-2 break-all text-accent hover:underline" href={i.href} target="_blank" rel="noreferrer" title={i.href}>{i.href.replace(/^https?:\/\/(www\.)?/, '')}</a>
	{:else if many}
		<span class="max-w-full rounded-xl border px-2 text-[11px] leading-5 break-words text-text-muted">{i.text}</span>
	{:else}
		<span class="line-clamp-3 break-words" title={i.text}>{i.text}</span>
	{/if}
{/snippet}

{#snippet field(r: Row)}
	{@render prop(r.name)}
	<dd class="flex min-h-8 min-w-0 flex-wrap items-center gap-1 py-1 text-text">
		{#each r.items as i, n (n)}{@render item(i, r.items.length > 1)}{:else}<span class="text-text-faint">Empty</span>{/each}
	</dd>
{/snippet}

<!-- another issue, a row to open it -->
{#snippet ref(r: Ref)}
	<button class="flex h-8 w-full min-w-0 items-center gap-2 rounded-md px-2 text-left hover:bg-hover" onclick={() => onopen(r.key)}>
		<StatusIcon cat={r.status.cat} name={r.status.name} />
		<JiraIcon url={r.typeIcon} title={r.type} />
		<span class="shrink-0 text-text-muted tabular-nums">{r.key}</span>
		<span class="min-w-0 flex-1 truncate text-text">{r.summary}</span>
	</button>
{/snippet}

{#snippet skeleton(lines: number)}
	<div class="flex animate-pulse flex-col gap-2.5 py-1" aria-label="Loading">
		{#each { length: lines }, n (n)}<div class="h-3 rounded bg-hover" style:width="{[92, 78, 85, 60][n % 4]}%"></div>{/each}
	</div>
{/snippet}

<aside class="@container flex min-h-0 w-full flex-1 flex-col bg-surface">
	<div class="flex h-11 shrink-0 items-center gap-1.5 border-b px-3 text-text-muted">
		{#if full}
			<button class="grid size-7 place-items-center rounded-md hover:bg-hover hover:text-text" aria-label="Back to list" title="Back to list (Esc)" onclick={onclose}><ArrowLeft class="size-4" /></button>
		{/if}
		<ProjectIcon name={issue.project.name} avatar={issue.project.avatar} />
		<span class="truncate max-sm:hidden">{issue.project.name}</span>
		{#if issue.parent}
			<span class="text-text-faint">›</span>
			<button class="flex min-w-0 items-center gap-1.5 rounded px-1 hover:bg-hover hover:text-text" title="{issue.parent.key} {issue.parent.summary}" onclick={() => onopen(issue.parent!.key)}>
				<JiraIcon url={issue.parent.typeIcon} title={issue.parent.type} />
				<span class="shrink-0 tabular-nums">{issue.parent.key}</span>
				<span class="max-w-48 truncate max-md:hidden">{issue.parent.summary}</span>
			</button>
		{/if}
		<span class="text-text-faint">›</span>
		<span class="shrink-0 text-text tabular-nums">{issue.key}</span>
		<span class="ml-auto"></span>
		{#if nav}
			<span class="text-[12px] text-text-faint tabular-nums max-sm:hidden">{nav.index + 1} / {nav.total}</span>
			<button class="grid size-7 place-items-center rounded-md hover:bg-hover hover:text-text disabled:opacity-40" aria-label="Previous issue" title="Previous (K)" disabled={!nav.prev} onclick={nav.prev}><ChevronUp class="size-4" /></button>
			<button class="grid size-7 place-items-center rounded-md hover:bg-hover hover:text-text disabled:opacity-40" aria-label="Next issue" title="Next (J)" disabled={!nav.next} onclick={nav.next}><ChevronDown class="size-4" /></button>
		{/if}
		{#if !full}
			<button class="grid size-7 place-items-center rounded-md text-text-faint hover:bg-hover hover:text-text" aria-label="Open full" title="Open (Enter)" onclick={() => onopen(issue.key)}><Maximize2 class="size-3.5" /></button>
		{/if}
		<a class="grid size-7 place-items-center rounded-md text-text-faint hover:bg-hover hover:text-text" href="{site}/browse/{issue.key}" target="_blank" rel="noreferrer" aria-label="Open in Jira" title="Open in Jira (O)"><ExternalLink class="size-4" /></a>
		{#if !full}
			<button class="grid size-7 place-items-center rounded-md text-text-faint hover:bg-hover hover:text-text" aria-label="Close" title="Close (Space)" onclick={onclose}><X class="size-4" /></button>
		{/if}
	</div>

	<div class="flex min-h-0 flex-1 flex-col overflow-y-auto @min-[48rem]:flex-row">
		<!-- the text in a readable column, centred in what the properties leave -->
		<div class="flex min-w-0 flex-1 flex-col gap-6 p-5 pt-4 @min-[48rem]:px-10 @min-[48rem]:pt-8">
			<div class="mx-auto flex w-full max-w-[46rem] flex-col gap-2">
				<!-- a one-line title that wraps: Enter saves instead of breaking the line -->
				{#key issue.summary}
					<textarea
						class="field-sizing-content -mx-2 resize-none rounded-md bg-transparent px-2 py-1 font-medium tracking-[-0.01em] break-words text-text outline-none focus:bg-hover {full ? 'text-[22px]' : 'text-[18px]'}"
						rows="1"
						value={issue.summary}
						onblur={(e) => rename(issue.key, e.currentTarget.value).catch(onerror)}
						onkeydown={(e) => e.key === 'Enter' && (e.preventDefault(), e.currentTarget.blur())}
					></textarea>
				{/key}
				{#if !loaded}
					{@render skeleton(4)}
				{:else if description}
					<Editor class="-mx-2 rounded-md px-2 py-1" content={description} placeholder="Add description…" people={findPeople} onsave={(d) => describe(issue.key, toAdf(d)).catch(onerror)} />
				{:else if issue.description}
					<!-- Server/DC's wiki markup; wiki.ts escapes it and links only http(s) -->
					<div class="tiptap">{@html wiki(text(issue.description))}</div>
				{:else}
					<p class="text-text-faint">No description</p>
				{/if}
				{#if issue.attachments?.length}
					<div class="mt-2 flex flex-wrap gap-2">
						{#each issue.attachments as a (a.id)}
							<a class="flex h-12 max-w-60 min-w-0 items-center gap-2.5 overflow-hidden rounded-md border bg-card pr-3 hover:bg-hover" href={url(a)} target="_blank" rel="noreferrer" title={a.name}>
								{#if rich && a.mime.startsWith('image/')}
									<img class="h-full w-12 shrink-0 border-r object-cover" src="/api/jira/api/3/attachment/thumbnail/{encodeURIComponent(a.id)}" alt="" loading="lazy" />
								{:else}
									<span class="grid h-full w-12 shrink-0 place-items-center border-r text-text-faint">
										{#if a.mime.startsWith('video/')}<Film class="size-4" />{:else}<FileIcon class="size-4" />{/if}
									</span>
								{/if}
								<span class="flex min-w-0 flex-col">
									<span class="truncate text-text">{a.name}</span>
									<span class="text-[12px] text-text-faint">{size(a.size)} · {ago(a.created)}</span>
								</span>
							</a>
						{/each}
					</div>
				{/if}
			</div>

			{#if issue.subtasks?.length}
				<section class="mx-auto flex w-full max-w-[46rem] flex-col">
					<h2 class="mb-1 flex items-center gap-2 font-medium text-text">
						Sub-issues
						<span class="text-[12px] font-normal text-text-faint tabular-nums">{done}/{issue.subtasks.length}</span>
						<span class="h-1 w-16 overflow-hidden rounded-full bg-hover"><span class="block h-full bg-[var(--st-done)]" style:width="{(done / issue.subtasks.length) * 100}%"></span></span>
					</h2>
					<div class="-mx-2 flex flex-col">{#each issue.subtasks as s (s.key)}{@render ref(s)}{/each}</div>
				</section>
			{/if}

			{#if links.length}
				<section class="mx-auto flex w-full max-w-[46rem] flex-col gap-2">
					{#each links as [label, ls] (label)}
						<div class="flex flex-col">
							<h2 class="mb-1 text-[12px] font-medium text-text-muted first-letter:uppercase">{label}</h2>
							<div class="-mx-2 flex flex-col">{#each ls ?? [] as l (l.issue.key)}{@render ref(l.issue)}{/each}</div>
						</div>
					{/each}
				</section>
			{/if}

			<section class="mx-auto flex w-full max-w-[46rem] flex-col gap-3 border-t pt-5">
				<h2 class="font-medium text-text">Activity</h2>
				{#if !loaded}
					{@render skeleton(3)}
				{:else}
					<p class="flex items-center gap-2 text-[12px] text-text-faint">
						<Avatar user={issue.reporter} class="size-4 text-[7px]" />
						<span><span class="text-text-muted">{issue.reporter?.name ?? 'Someone'}</span> created the issue · {ago(issue.created)}</span>
					</p>
				{/if}
				{#each activity as e (e.comment?.id ?? `h${e.change?.id}`)}
					{#if e.comment}
						{@const c = e.comment}
						<article class="flex flex-col gap-1.5 rounded-lg border bg-card px-3 py-2.5 {c.pending ? 'opacity-60' : ''}">
							<div class="flex items-center gap-2">
								<Avatar user={c.author} class="size-5 text-[9px]" />
								<span class="font-medium text-text">{c.author?.name ?? 'Someone'}</span>
								<span class="text-[12px] text-text-faint" title={new Date(c.created).toLocaleString()}>{c.pending ? 'sending…' : ago(c.created)}</span>
							</div>
							{#if typeof c.body === 'string' || !c.body}
								<div class="tiptap comment">{@html wiki(text(c.body))}</div>
							{:else}
								<!-- generateHTML escapes text, and adf.ts keeps only http(s) and mailto links -->
								<div class="tiptap comment">{@html html(c.body, issue.attachments)}</div>
							{/if}
						</article>
					{:else if e.change}
						{@const h = e.change}
						<!-- a change is a quiet line between comments -->
						{#each h.items.filter((i) => !quiet(i.id, meta)) as i, n (n)}
							<p class="flex min-w-0 items-center gap-2 text-[12px] text-text-faint" title={new Date(h.created).toLocaleString()}>
								<Avatar user={h.author} class="size-4 text-[7px]" />
								<span class="min-w-0 truncate">
									<span class="text-text-muted">{h.author?.name ?? 'Someone'}</span>
									{#if i.added || i.removed}
										{#if i.added?.length}added {i.field} <span class="text-text-muted">{i.added.join(', ')}</span>{/if}{#if i.added?.length && i.removed?.length}, {/if}{#if i.removed?.length}removed {i.added?.length ? '' : `${i.field} `}<span class="line-through">{i.removed.join(', ')}</span>{/if}
									{:else}
										{@const from = i.from && i.date ? when(i.from) : i.from}
										{@const to = i.to && i.date ? when(i.to) : i.to}
										{#if (from?.length ?? 0) > 80 || (to?.length ?? 0) > 80}changed {i.field}{:else if !to}removed {i.field}{#if from} <span class="line-through">{from}</span>{/if}{:else if !from}set {i.field} to <span class="text-text-muted">{to}</span>{:else}changed {i.field}
											<span class="line-through">{from}</span> → <span class="text-text-muted">{to}</span>{/if}
									{/if}
									· {ago(h.created)}
								</span>
							</p>
						{/each}
					{/if}
				{/each}
				<form class="flex flex-col gap-2 rounded-lg border bg-card p-2 focus-within:border-accent" onsubmit={(e) => (e.preventDefault(), send())}>
					{#if rich}
						{#key sent}
							<Editor class="min-h-12 px-1" content={back} bind:doc people={findPeople} placeholder="Leave a comment…" onsubmit={send} />
						{/key}
					{:else}
						<textarea
							class="field-sizing-content min-h-12 resize-none bg-transparent px-1 text-text outline-none placeholder:text-text-faint"
							placeholder="Leave a comment…"
							bind:value={draft}
							onkeydown={(e) => e.key === 'Enter' && (e.metaKey || e.ctrlKey) && (e.preventDefault(), send())}
						></textarea>
					{/if}
					<button class="h-7 self-end rounded-md bg-accent px-3 text-white hover:brightness-110 disabled:opacity-50" disabled={rich ? !(doc && toAdf(doc)) : !draft.trim()}>Comment</button>
				</form>
			</section>
		</div>

		<!-- properties: Jiro's own, then the fields the project actually uses; the rest folded under More -->
		<div class="order-first shrink-0 border-b px-5 py-3 @min-[48rem]:order-last @min-[48rem]:w-72 @min-[48rem]:border-b-0 @min-[48rem]:border-l @min-[48rem]:pt-6">
			<dl class="grid grid-cols-[6.5rem_minmax(0,1fr)] gap-x-2 @min-[48rem]:sticky @min-[48rem]:top-0">
				{@render prop('Status')}
				<dd class="flex h-8 min-w-0 items-center">
					<button class="-ml-2 flex h-7 items-center gap-2 rounded-md px-2 text-text hover:bg-hover" data-status-button title="Change status (S)" onclick={(e) => onstatus(e.currentTarget, issue)}>
						<StatusIcon cat={issue.status.cat} name={issue.status.name} /><span class="truncate">{issue.status.name}</span>
					</button>
				</dd>
				{#if issue.priority}
					{@render prop('Priority')}
					<dd class="flex h-8 min-w-0 items-center gap-2 text-text"><JiraIcon url={issue.priorityIcon} title={issue.priority} /><span class="truncate">{issue.priority}</span></dd>
				{/if}
				{@render prop('Assignee')}
				<dd class="flex h-8 min-w-0 items-center gap-2 text-text"><Avatar user={issue.assignee} /><span class="truncate">{issue.assignee?.name ?? 'Unassigned'}</span></dd>
				{@render prop('Type')}
				<dd class="flex h-8 min-w-0 items-center gap-2 text-text"><JiraIcon url={issue.typeIcon} title={issue.type} /><span class="truncate">{issue.type}</span></dd>
				{#if issue.labels.length}
					{@render prop('Labels')}
					<dd class="flex min-h-8 min-w-0 flex-wrap items-center gap-1 py-1.5">
						{#each issue.labels as l (l)}<span class="rounded-full border px-2 text-[11px] leading-5 text-text-muted">{l}</span>{/each}
					</dd>
				{/if}
				{#each fields.shown as r (r.id)}{@render field(r)}{/each}
				{@render prop('Reporter')}
				<dd class="flex h-8 min-w-0 items-center gap-2 text-text"><Avatar user={issue.reporter} /><span class="truncate">{issue.reporter?.name ?? '—'}</span></dd>
				{@render prop('Created')}
				<dd class="flex h-8 items-center text-text-muted" title={new Date(issue.created).toLocaleString()}>{ago(issue.created)}</dd>
				{@render prop('Updated')}
				<dd class="flex h-8 items-center text-text-muted" title={new Date(issue.updated).toLocaleString()}>{ago(issue.updated)}</dd>
				{#if fields.more.length}
					<button class="col-span-2 mt-2 flex h-7 items-center gap-1.5 justify-self-start rounded-md px-2 -ml-2 text-[12px] text-text-muted hover:bg-hover hover:text-text" aria-expanded={showMore} onclick={() => (showMore = !showMore)}>
						<ChevronDown class="size-3.5 transition-transform {showMore ? 'rotate-180' : ''}" />
						{showMore ? 'Less' : `More fields · ${fields.more.length}`}
					</button>
					{#if showMore}{#each fields.more as r (r.id)}{@render field(r)}{/each}{/if}
				{/if}
			</dl>
		</div>
	</div>
</aside>
