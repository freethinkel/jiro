<script lang="ts">
	import ChevronRight from '@lucide/svelte/icons/chevron-right';
	import type { Group } from '#lib/board.ts';
	import type { Issue } from '#lib/jira.ts';
	import { day } from '#lib/ui.ts';
	import Avatar from './Avatar.svelte';
	import JiraIcon from './JiraIcon.svelte';
	import StatusIcon from './StatusIcon.svelte';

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

	function click(e: MouseEvent, issue: Issue) {
		const icon = (e.target as Element).closest('[data-status]');
		if (icon) onstatus(icon, issue);
		else onselect(issue.key);
	}
</script>

<!-- a container: with the issue panel open the rows drop their labels and status names before the title gives way -->
<div class="@container flex min-h-0 flex-1 flex-col bg-sidebar">
	<div class="flex flex-1 flex-col gap-3 overflow-y-auto p-3">
		{#each groups as g (g.id)}
			<!-- overflow-clip, not hidden: the heading stays sticky against the scroller -->
			<section class="shrink-0 overflow-clip rounded-xl border bg-card">
				<button class="sticky top-0 z-[1] flex h-9 w-full items-center gap-2 border-b bg-card/95 pl-3 text-left text-text backdrop-blur" aria-expanded={!collapsed[g.id]} onclick={() => (collapsed[g.id] = !collapsed[g.id])}>
					<ChevronRight class="size-3.5 text-text-faint transition-transform {collapsed[g.id] ? '' : 'rotate-90'}" />
					{#if g.cat}<StatusIcon cat={g.cat} />{:else if g.issues[0]?.assignee && g.id === g.issues[0].assignee.id}<Avatar user={g.issues[0].assignee} />{/if}
					<span class="font-medium">{g.label}</span>
					<span class="text-text-faint tabular-nums">{g.issues.length}</span>
				</button>
				{#if !collapsed[g.id]}
					{#each g.issues as i, n (i.key)}
						<button
							class="flex h-9 w-full items-center gap-3 pr-4 pl-3 [contain-intrinsic-size:auto_2.25rem] [content-visibility:auto] text-left max-md:h-12 max-md:text-[14px] {n ? 'border-t' : ''} {selected === i.key ? 'bg-accent-tint' : 'hover:bg-hover'}"
							data-key={i.key}
							onclick={(e) => click(e, i)}
						>
							{#if has('priority')}<span class="grid w-4 shrink-0 place-items-center">{#if i.priority}<JiraIcon url={i.priorityIcon} title={i.priority} />{/if}</span>{/if}
							{#if has('key')}<span class="w-[5.5rem] shrink-0 truncate text-text-muted tabular-nums @max-sm:hidden">{i.key}</span>{/if}
							<span class="-m-1 grid place-items-center rounded p-1 hover:bg-selected" data-status title="Change status (S)"><StatusIcon cat={i.status.cat} name={i.status.name} /></span>
							{#if has('type')}<JiraIcon url={i.typeIcon} title={i.type} />{/if}
							<span class="min-w-0 flex-1 truncate text-text {unread(i) ? 'font-medium' : ''}">{i.summary}</span>
							{#if unread(i)}<span class="size-1.5 shrink-0 rounded-full bg-accent" title="Updated since you looked"></span>{/if}
							{#if has('labels')}
								{#each i.labels.slice(0, 2) as l (l)}
									<span class="flex h-5 max-w-32 items-center truncate rounded-full border px-2 text-[11px] text-text-muted @max-3xl:hidden">{l}</span>
								{/each}
							{/if}
							{#if has('status')}<span class="shrink-0 truncate text-[12px] text-text-faint @max-xl:hidden">{i.status.name}</span>{/if}
							{#if has('assignee')}<Avatar user={i.assignee} />{/if}
							{#if has('updated')}<span class="w-12 shrink-0 text-right text-[12px] text-text-faint @max-md:hidden">{day(i.updated)}</span>{/if}
						</button>
					{/each}
				{/if}
			</section>
		{/each}
	</div>
</div>
