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
		onstatus
	}: { groups: Group[]; /** Updated since last looked at: a dot. */ unread: (i: Issue) => boolean; /** The properties a row shows (Display). */ show: string[]; selected: string | null; onselect: (key: string) => void; onstatus: (el: Element, issue: Issue) => void } = $props();

	let collapsed = $state<Record<string, boolean>>({ done: true });
	const has = (p: string) => show.includes(p);
	// the key column as wide as the longest key, so the status icons line up without a gap after DEMO-1
	const keyWidth = $derived(Math.max(0, ...groups.flatMap((g) => g.issues.map((i) => i.key.length))) + 1);

	// the pipelines of the MRs the open issues link to (known once an issue was opened: its fields hold the link)
	$effect(() => {
		for (const g of groups) for (const i of g.issues) if (i.status.cat !== 'done') for (const u of mrsOf(i, $linked)) loadMr(u, i.key);
	});

	function click(e: MouseEvent, issue: Issue) {
		const icon = (e.target as Element).closest('[data-status]');
		if (icon) onstatus(icon, issue);
		else onselect(issue.key);
	}
</script>

<!-- a container: with the issue panel open the rows drop their labels and status names before the title gives way -->
<!-- one surface, as in Linear: a tinted band heads each group, the rows are told apart by air, not lines -->
<div class="@container flex min-h-0 flex-1 flex-col">
	<div class="flex flex-1 flex-col overflow-y-auto px-1.5 pb-[calc(0.75rem+var(--page-bottom))]">
		{#each groups as g (g.id)}
			<!-- overflow-clip, not hidden: the heading stays sticky against the scroller -->
			<section class="shrink-0 overflow-clip">
				<!-- the band is opaque (hover over surface), so rows scroll under it unseen -->
				<!-- the chevron shows on hover, or while folded: an open group needs no reminder that it is open -->
				<button class="group sticky top-0 z-[1] mt-1.5 flex h-9 w-full items-center gap-2 rounded-md bg-[color-mix(in_srgb,var(--hover)_80%,var(--surface))] pl-2.5 text-left text-text" aria-expanded={!collapsed[g.id]} onclick={() => (collapsed[g.id] = !collapsed[g.id])}>
					<ChevronRight class="size-3.5 text-text-faint transition {collapsed[g.id] ? '' : 'rotate-90 opacity-0 group-hover:opacity-100 group-focus-visible:opacity-100'}" />
					{#if g.cat}<StatusIcon cat={g.cat} />{:else if g.issues[0]?.assignee && g.id === g.issues[0].assignee.id}<Avatar user={g.issues[0].assignee} />{/if}
					<span class="font-medium">{g.label}</span>
					<span class="text-text-faint tabular-nums">{g.issues.length}</span>
				</button>
				{#if !collapsed[g.id]}
					{#each g.issues as i (i.key)}
						<button
							class="flex h-11 w-full items-center gap-3 rounded-md pr-3 pl-4 [contain-intrinsic-size:auto_2.75rem] [content-visibility:auto] text-left max-md:h-12 max-md:text-[0.875rem] {selected === i.key ? 'bg-accent-tint' : 'mouse-hover:bg-hover'}"
							data-key={i.key}
							onclick={(e) => click(e, i)}
						>
							{#if has('priority')}<span class="grid w-4 shrink-0 place-items-center">{#if i.priority}<JiraIcon url={i.priorityIcon} title={i.priority} />{/if}</span>{/if}
							{#if has('key')}<span class="shrink-0 truncate text-text-muted tabular-nums @max-sm:hidden" style:width="{keyWidth}ch">{i.key}</span>{/if}
							<span class="-m-1 grid place-items-center rounded p-1 hover:bg-selected" data-status title="Change status (S)"><StatusIcon cat={i.status.cat} name={i.status.name} /></span>
							{#if has('type')}<JiraIcon url={i.typeIcon} title={i.type} />{/if}
							<span class="min-w-0 flex-1 truncate text-text {unread(i) ? 'font-medium' : ''}">{i.summary}</span>
							{#if unread(i)}<span class="size-1.5 shrink-0 rounded-full bg-accent" title="Updated since you looked"></span>{/if}
							{#each mrsOf(i, $linked) as u (u)}<MrStatus url={u} compact />{/each}
							{#if has('labels')}
								{#each i.labels.slice(0, 2) as l (l)}
									<span class="flex h-5 max-w-32 shrink-0 items-center gap-1.5 rounded-full border px-2 text-[0.6875rem] text-text-muted @max-3xl:hidden"><span class="size-1.5 shrink-0 rounded-full" style:background={color(l)}></span><span class="truncate">{l}</span></span>
								{/each}
							{/if}
							{#if has('status')}<span class="shrink-0 truncate text-[0.75rem] text-text-faint @max-xl:hidden">{i.status.name}</span>{/if}
							{#if has('assignee')}<Avatar user={i.assignee} />{/if}
							{#if has('updated')}<span class="w-12 shrink-0 text-right text-[0.75rem] text-text-faint @max-md:hidden">{day(i.updated)}</span>{/if}
						</button>
					{/each}
				{/if}
			</section>
		{/each}
	</div>
</div>
