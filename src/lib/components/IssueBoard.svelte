<script lang="ts">
	import { columns, type Column } from '#lib/board.ts';
	import type { BoardColumn, Issue, Status } from '#lib/jira.ts';
	import { moveTo, transitionsOf } from '#lib/store.ts';
	import Avatar from './Avatar.svelte';
	import JiraIcon from './JiraIcon.svelte';
	import StatusIcon from './StatusIcon.svelte';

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

<div class="flex min-h-0 flex-1 gap-3 overflow-x-auto bg-sidebar p-3">
	{#each cols as c (c.id)}
		<section
			class="flex w-72 shrink-0 flex-col rounded-xl border bg-card/60 transition-colors {over === c.id ? 'border-accent bg-accent-tint' : ''} {drag && !can(c) && !c.issues.some((i) => i.key === drag?.key) ? 'opacity-50' : ''}"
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
						class="flex flex-col gap-2 rounded-lg border bg-card p-2.5 text-left shadow-xs [contain-intrinsic-size:auto_5rem] [content-visibility:auto] {selected === i.key ? 'border-accent' : 'hover:border-text-faint/40'} {drag?.key === i.key ? 'opacity-40' : ''}"
						data-key={i.key}
						draggable="true"
						ondragstart={(e) => dragstart(e, i)}
						ondragend={() => (drag = over = null)}
						onclick={() => onselect(i.key)}
					>
						<span class="line-clamp-3 break-words text-text">{i.summary}</span>
						<span class="flex min-w-0 items-center gap-1.5">
							{#if show.includes('type')}<JiraIcon url={i.typeIcon} title={i.type} />{/if}
							{#if show.includes('priority') && i.priority}<JiraIcon url={i.priorityIcon} title={i.priority} />{/if}
							{#if show.includes('key')}<span class="text-[12px] text-text-muted tabular-nums">{i.key}</span>{/if}
							{#if unread(i)}<span class="size-1.5 shrink-0 rounded-full bg-accent" title="Updated since you looked"></span>{/if}
							{#if show.includes('assignee')}<span class="ml-auto"><Avatar user={i.assignee} /></span>{/if}
						</span>
						{#if show.includes('labels') && i.labels.length}
							<span class="flex flex-wrap gap-1">
								{#each i.labels.slice(0, 3) as l (l)}<span class="max-w-32 truncate rounded-full border px-1.5 text-[11px] leading-4 text-text-muted">{l}</span>{/each}
							</span>
						{/if}
					</button>
				{/each}
			</div>
		</section>
	{/each}
</div>
