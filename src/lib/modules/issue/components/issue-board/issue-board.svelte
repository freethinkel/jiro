<script lang="ts">
	import { columns, type Column } from '#lib/modules/issue/model/grouping.ts';
	import type { BoardColumn, Issue, Status } from '#lib/shared/jira/api.ts';
	import { moveTo, transitionsOf } from '#lib/modules/issue/model/index.ts';
	import { Avatar } from '#lib/shared/components/avatar/index.ts';
	import { color } from '#lib/shared/helpers/ui.ts';
	import { JiraIcon } from '#lib/shared/components/jira-icon/index.ts';
	import { StatusIcon } from '#lib/modules/issue/components/status-icon/index.ts';

	let {
		issues,
		show,
		unread,
		config,
		selected,
		onselect,
		onerror
	}: { issues: Issue[]; /** Updated since last looked at: a dot. */ unread: (i: Issue) => boolean; /** The properties a card shows (Display). */ show: string[]; /** Jira's columns, on a board view. */ config?: BoardColumn[]; selected: string | null; onselect: (key: string) => void; onerror: (e: unknown) => void } = $props();

	// the card being dragged and the statuses its workflow lets it go to (they arrive with its transitions)
	let drag = $state<{ key: string; targets: Status[] } | null>(null);
	let over = $state<string | null>(null);
	const cols = $derived(columns(issues, drag?.targets, config));
	const can = (c: Column) => !!drag && drag.targets.some((s) => c.statuses.includes(s.id));

	function dragstart(e: DragEvent, i: Issue) {
		e.dataTransfer!.effectAllowed = 'move';
		e.dataTransfer!.setData('text/plain', `${i.key} ${i.summary}`);
		// next frame: the browser takes the card's picture before new columns shift the board
		requestAnimationFrame(() => (drag = { key: i.key, targets: [] }));
		transitionsOf(i.key).then((ts) => drag?.key === i.key && (drag = { key: i.key, targets: ts.map((t) => t.to) }));
	}

	function drop(e: DragEvent, c: Column) {
		e.preventDefault();
		const key = drag?.key;
		drag = over = null;
		if (key) moveTo(key, c.statuses).catch(onerror);
	}
</script>

<!-- one surface, as in Linear and the list: a column is a faint tint with no frame, the cards are the only boxes -->
<div class="flex min-h-0 flex-1 gap-2 overflow-x-auto px-3 pb-3">
	{#each cols as c (c.id)}
		<section
			class="flex w-72 shrink-0 flex-col rounded-lg transition-colors {over === c.id ? 'bg-accent-tint ring-1 ring-accent/40' : 'bg-[color-mix(in_srgb,var(--hover)_45%,var(--surface))]'} {drag && !can(c) && !c.issues.some((i) => i.key === drag?.key) ? 'opacity-50' : ''}"
			ondragover={(e) => can(c) && (e.preventDefault(), (over = c.id))}
			ondragleave={(e) => !(e.currentTarget as Element).contains(e.relatedTarget as Node) && (over = null)}
			ondrop={(e) => drop(e, c)}
			aria-label={c.name}
		>
			<div class="flex h-10 shrink-0 items-center gap-2 px-3 text-text">
				<StatusIcon cat={c.cat} name={c.name} />
				<span class="truncate font-medium">{c.name}</span>
				<span class="text-text-faint tabular-nums">{c.issues.length}</span>
			</div>
			<div class="flex min-h-0 flex-1 flex-col gap-1.5 overflow-y-auto px-2 pb-2">
				{#each c.issues as i (i.key)}
					<button
						class="flex flex-col gap-1.5 rounded-lg border border-transparent bg-card px-3 py-2.5 text-left shadow-[0_0_0_1px_var(--border),0_1px_2px_rgb(0_0_0/0.04)] [contain-intrinsic-size:auto_5rem] [content-visibility:auto] {selected === i.key ? 'border-accent' : 'mouse-hover:shadow-[0_0_0_1px_var(--border),0_2px_6px_rgb(0_0_0/0.06)]'} {drag?.key === i.key ? 'opacity-40' : ''}"
						data-key={i.key}
						draggable="true"
						ondragstart={(e) => dragstart(e, i)}
						ondragend={() => (drag = over = null)}
						onclick={() => onselect(i.key)}
					>
						<!-- Linear's card: the key and who on top, the title, then the rest only if there is any -->
						{#if show.includes('key') || show.includes('assignee') || unread(i)}
							<span class="flex h-5 min-w-0 items-center gap-1.5">
								{#if show.includes('key')}<span class="text-[12px] text-text-faint tabular-nums">{i.key}</span>{/if}
								{#if unread(i)}<span class="size-1.5 shrink-0 rounded-full bg-accent" title="Updated since you looked"></span>{/if}
								{#if show.includes('assignee')}<span class="ml-auto"><Avatar user={i.assignee} /></span>{/if}
							</span>
						{/if}
						<span class="line-clamp-3 break-words text-text {unread(i) ? 'font-medium' : ''}">{i.summary}</span>
						<!-- a chip only around an icon Jira has: a priority without one would be an empty frame -->
						{#if (show.includes('priority') && i.priorityIcon) || (show.includes('type') && i.typeIcon) || (show.includes('labels') && i.labels.length)}
							<span class="flex min-w-0 flex-wrap items-center gap-1">
								{#if show.includes('priority') && i.priorityIcon}<span class="grid h-5 place-items-center rounded-md border px-1"><JiraIcon url={i.priorityIcon} title={i.priority ?? ''} /></span>{/if}
								{#if show.includes('type') && i.typeIcon}<span class="grid h-5 place-items-center rounded-md border px-1"><JiraIcon url={i.typeIcon} title={i.type} /></span>{/if}
								{#if show.includes('labels')}
									{#each i.labels.slice(0, 3) as l (l)}<span class="flex h-5 max-w-32 items-center gap-1.5 rounded-full border px-2 text-[11px] text-text-muted"><span class="size-1.5 shrink-0 rounded-full" style:background={color(l)}></span><span class="truncate">{l}</span></span>{/each}
								{/if}
							</span>
						{/if}
					</button>
				{/each}
			</div>
		</section>
	{/each}
</div>
