<script lang="ts">
	import ChevronRight from '@lucide/svelte/icons/chevron-right';
	import type { Group } from '#lib/modules/issue/model/grouping.ts';
	import type { Issue } from '#lib/shared/jira/api.ts';
	import { color, day } from '#lib/shared/helpers/ui.ts';
	import { Avatar } from '#lib/shared/components/avatar/index.ts';
	import { JiraIcon } from '#lib/shared/components/jira-icon/index.ts';
	import { StatusIcon } from '#lib/modules/issue/components/status-icon/index.ts';
	import { MrStatus } from '#lib/modules/issue/components/mr-status/index.ts';
	import { linked, loadMr, mrsOf } from '#lib/modules/issue/model/index.ts';

	let {
		groups,
		show,
		unread,
		selected,
		onselect,
		onstatus,
		onmove,
		marked = [],
		onmark
	}: { groups: Group[]; /** Updated since last looked at: a dot. */ unread: (i: Issue) => boolean; /** The properties a row shows (Display). */ show: string[]; selected: string | null; onselect: (key: string) => void; onstatus: (el: Element, issue: Issue) => void; /** A row dropped on another group; none: rows stay put. */ onmove?: (key: string, g: Group) => void; /** The rows marked for a change to all of them. */ marked?: string[]; /** ⌘/Ctrl-click marks a row or unmarks it, ⇧-click marks up to it (`range`). */ onmark?: (key: string, range: boolean) => void } = $props();

	// the row being dragged to another group, and the group under it. ponytail: HTML drag and drop, as the board: a long
	// press on iOS; a pointer-driven drag if a phone needs it to feel native
	let drag = $state<string | null>(null);
	let over = $state<string | null>(null);
	const home = (g: Group) => g.issues.some((i) => i.key === drag);
	function drop(e: DragEvent, g: Group) {
		e.preventDefault();
		const key = drag;
		drag = over = null;
		if (key) onmove?.(key, g);
	}

	let collapsed = $state<Record<string, boolean>>({ done: true });
	const has = (p: string) => show.includes(p);
	// the key column as wide as the longest key, so the status icons line up without a gap after DEMO-1
	const keyWidth = $derived(Math.max(0, ...groups.flatMap((g) => g.issues.map((i) => i.key.length))) + 1);

	// the MRs the rows link to, done ones too as Linear shows them (known once an issue was opened: its fields hold the
	// link); a folded group asks nothing (mr.model.ts asks four at a time)
	$effect(() => {
		if (has('mrs')) for (const g of groups) if (!collapsed[g.id]) for (const i of g.issues) for (const u of mrsOf(i, $linked)) loadMr(u, i.key);
	});

	function click(e: MouseEvent, issue: Issue) {
		const icon = (e.target as Element).closest('[data-status]');
		if (onmark && (e.metaKey || e.ctrlKey || e.shiftKey)) onmark(issue.key, e.shiftKey);
		else if (icon) onstatus(icon, issue);
		else onselect(issue.key);
	}
</script>

<!-- a container: with the issue panel open the rows drop their labels and status names before the title gives way -->
<!-- one surface, as in Linear: a tinted band heads each group, the rows are told apart by air, not lines -->
<div class="@container flex min-h-0 flex-1 flex-col">
	<div class="flex flex-1 flex-col overflow-y-auto px-1.5 pb-[calc(0.75rem+var(--page-bottom)+var(--tab-bar))]">
		{#each groups as g (g.id)}
			<!-- overflow-clip, not hidden: the heading stays sticky against the scroller -->
			<!-- a drop target for a row from another group; the rows are the controls -->
			<!-- svelte-ignore a11y_no_static_element_interactions -->
			<section
				class="shrink-0 overflow-clip rounded-md transition-colors {over === g.id ? 'bg-accent-tint' : ''}"
				ondragover={(e) => drag && !home(g) && (e.preventDefault(), (over = g.id))}
				ondragleave={(e) => !(e.currentTarget as Element).contains(e.relatedTarget as Node) && (over = null)}
				ondrop={(e) => drop(e, g)}
			>
				<!-- the band is opaque (hover over surface), so rows scroll under it unseen -->
				<!-- the chevron always shows, open or folded: a touch screen has no hover to reveal it -->
				<button class="group sticky top-0 z-[1] mt-1.5 flex h-9 max-md:mt-3 max-md:px-3.5 max-md:text-small w-full items-center gap-2 rounded-md bg-[color-mix(in_srgb,var(--hover)_80%,var(--surface))] pl-2.5 text-left text-text max-md:bg-surface max-md:text-text-muted" aria-expanded={!collapsed[g.id]} onclick={() => (collapsed[g.id] = !collapsed[g.id])}>
					<ChevronRight class="size-3.5 text-text-faint transition max-md:order-last {collapsed[g.id] ? '' : 'rotate-90'}" />
					{#if g.cat}<StatusIcon cat={g.cat} />{:else if g.issues[0]?.assignee && g.id === g.issues[0].assignee.id}<Avatar user={g.issues[0].assignee} />{/if}
					<span class="font-medium max-md:font-semibold">{g.label}</span>
					<span class="text-text-faint tabular-nums">{g.issues.length}</span>
				</button>
				{#if !collapsed[g.id]}
					{#each g.issues as i (i.key)}
						<button
							class="flex h-9 w-full items-center gap-3 rounded-md pr-3 pl-4 max-md:px-3.5 [contain-intrinsic-size:auto_2.25rem] [content-visibility:auto] text-left max-md:h-12 {marked.includes(i.key) ? 'bg-selected' : selected === i.key ? 'bg-accent-tint' : 'mouse-hover:bg-hover'} {drag === i.key ? 'opacity-40' : ''}"
							data-key={i.key}
							aria-pressed={marked.includes(i.key) || undefined}
							draggable={!!onmove}
							ondragstart={(e) => (e.dataTransfer!.setData('text/plain', `${i.key} ${i.summary}`), requestAnimationFrame(() => (drag = i.key)))}
							ondragend={() => (drag = over = null)}
							onclick={(e) => click(e, i)}
						>
							{#if has('priority')}<span class="grid w-4 shrink-0 place-items-center">{#if i.priority}<JiraIcon url={i.priorityIcon} title={i.priority} />{/if}</span>{/if}
							{#if has('key')}<span class="shrink-0 truncate text-text-muted tabular-nums @max-sm:hidden" style:width="{keyWidth}ch">{i.key}</span>{/if}
							<span class="-m-1 grid place-items-center rounded p-1 hover:bg-selected" data-status title="Change status (S)"><StatusIcon cat={i.status.cat} name={i.status.name} /></span>
							{#if has('type')}<JiraIcon url={i.typeIcon} title={i.type} />{/if}
							<!-- the title and the chips give way together, as Linear's: the longer the more; a chip down to its icon, its
							     text clipped, the title down to a few words -->
							<span class="min-w-24 flex-auto truncate text-text {unread(i) ? 'font-medium' : ''}">{i.summary}</span>
							{#if unread(i)}<span class="size-1.5 shrink-0 rounded-full bg-accent" title="Updated since you looked"></span>{/if}
							<span class="flex min-w-0 items-center justify-end gap-1 overflow-hidden">
								{#if has('labels')}
									{#each i.labels.slice(0, 2) as l (l)}
										<span class="flex h-5 max-w-32 min-w-5.5 items-center gap-1.5 overflow-hidden rounded-full border px-2 text-tiny text-text-muted" title={l}><span class="size-1.5 shrink-0 rounded-full" style:background={color(l)}></span><span class="min-w-0 overflow-hidden whitespace-nowrap">{l}</span></span>
									{/each}
								{/if}
								{#if has('mrs')}{#each mrsOf(i, $linked) as u (u)}<MrStatus url={u} compact />{/each}{/if}
							</span>
							{#if has('status')}<span class="shrink-0 truncate text-small text-text-faint @max-xl:hidden">{i.status.name}</span>{/if}
							{#if has('assignee')}<Avatar user={i.assignee} />{/if}
							{#if has('updated')}<span class="w-12 shrink-0 text-right text-small text-text-faint @max-md:hidden">{day(i.updated)}</span>{/if}
						</button>
					{/each}
				{/if}
			</section>
		{/each}
	</div>
</div>
