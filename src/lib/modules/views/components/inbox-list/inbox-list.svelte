<script lang="ts">
	import AtSign from '@lucide/svelte/icons/at-sign';
	import CircleCheck from '@lucide/svelte/icons/circle-check';
	import CircleX from '@lucide/svelte/icons/circle-x';
	import type { Event } from '#lib/modules/issue/model/index.ts';
	import { issues, look, seen } from '#lib/modules/issue/model/index.ts';
	import { fresh, inbox } from '#lib/modules/views/model/index.ts';
	import { ago } from '#lib/shared/helpers/ui.ts';
	import { Avatar } from '#lib/shared/components/avatar/index.ts';
	import { StatusIcon } from '#lib/modules/issue/components/status-icon/index.ts';

	let { selected, onselect }: { selected: string | null; onselect: (key: string) => void } = $props();

	// an issue a line, Linear's way: its newest event, and how many are unread
	const rows = $derived.by(() => {
		const by = new Map<string, Event[]>();
		for (const e of $inbox) by.set(e.key, [...(by.get(e.key) ?? []), e]);
		return [...by.values()].map((events) => ({ last: events[0], unread: events.filter((e) => fresh($seen, e)).length, mention: events.some((e) => e.kind === 'mention' && fresh($seen, e)) }));
	});
	const anyUnread = $derived(rows.some((r) => r.unread));

	// the lines under a day's heading: Today, Yesterday, then Earlier
	const DAY = 864e5;
	function dayOf(at: string) {
		const midnight = new Date().setHours(0, 0, 0, 0);
		const t = new Date(at).getTime();
		return t >= midnight ? 'Today' : t >= midnight - DAY ? 'Yesterday' : 'Earlier';
	}

	const VERB: Record<Event['kind'], string> = { mention: 'mentioned you', comment: 'commented', assigned: '', status: 'moved it', change: '', failed: '', passed: '' };
	const PIPELINE = new Set<Event['kind']>(['failed', 'passed']);

	// system notifications: asked once, on a click (browsers allow the ask only then)
	let asking = $state(typeof Notification !== 'undefined' && Notification.permission === 'default');
	const allow = () => Notification.requestPermission().finally(() => (asking = Notification.permission === 'default'));
</script>

<!-- a phone's sheet scrolls all of this: the title stays at its top (over the sheet's own padding, hence -top-2), a
     line under it where the list scrolls away -->
<div class="flex items-center px-3 pt-2 pb-1 max-md:sticky max-md:-top-2 max-md:z-[1] max-md:border-b max-md:bg-surface max-md:pb-2">
	<h2 class="mr-auto font-medium">Inbox</h2>
	{#if asking}
		<button class="rounded-md px-2 py-1 text-small text-text-faint hover:bg-hover hover:text-text" title="Mentions and failed pipelines, while Jiro is in the background" onclick={allow}>Notify me</button>
	{/if}
	{#if anyUnread}
		<button class="rounded-md px-2 py-1 text-small text-text-faint hover:bg-hover hover:text-text" onclick={() => rows.forEach((r) => r.unread && $issues[r.last.key] && look($issues[r.last.key]))}>Mark all read</button>
	{/if}
</div>
{#if !rows.length}
	<p class="px-3 pt-1 pb-3 text-text-faint">Nothing yet: comments, status changes and mentions on the issues you’re on show here.</p>
{:else}
	<div class="flex flex-1 flex-col overflow-y-auto px-1.5 pb-2 max-md:overflow-visible">
		{#each rows as { last, unread, mention }, n (last.key)}
			{@const i = $issues[last.key]}
			{@const day = dayOf(last.at)}
			{#if n === 0 || dayOf(rows[n - 1].last.at) !== day}<h3 class="px-3 pt-2 pb-1 text-tiny font-medium text-text-faint">{day}</h3>{/if}
			<div class="relative">
				<button class="flex w-full items-start gap-3 rounded-md px-3 py-2 text-left {selected === last.key ? 'bg-accent-tint' : 'mouse-hover:bg-hover'}" data-key={last.key} onclick={() => onselect(last.key)}>
					{#if last.kind === 'failed'}<CircleX class="mt-0.5 size-5 shrink-0 text-danger" />
					{:else if last.kind === 'passed'}<CircleCheck class="mt-0.5 size-5 shrink-0 text-success" />
					{:else}<Avatar user={last.who} class="mt-0.5 size-5 text-[0.5625rem]" />{/if}
					<span class="flex min-w-0 flex-1 flex-col gap-0.5">
						<span class="flex min-w-0 items-center gap-2">
							{#if i}<StatusIcon cat={i.status.cat} name={i.status.name} />{/if}
							<span class="shrink-0 text-text-muted tabular-nums">{last.key}</span>
							<span class="min-w-0 truncate text-text {unread ? 'font-medium' : ''}">{i?.summary ?? ''}</span>
						</span>
						<span class="truncate text-small text-text-muted">
							{#if !PIPELINE.has(last.kind)}<span class="text-text">{last.who?.name ?? 'Someone'}</span>{/if}
							{VERB[last.kind]}{last.kind === 'comment' || last.kind === 'mention' ? ':' : ''}
							{last.text}
						</span>
					</span>
					<span class="flex shrink-0 flex-col items-end gap-1 text-small text-text-faint">
						{ago(last.at)}
						<span class="flex items-center gap-1">
							{#if mention}<AtSign class="size-3 text-accent" />{/if}
							<!-- room for the dot, a button of its own over the row's -->
							{#if unread}<span class="size-1.5"></span>{/if}
						</span>
					</span>
				</button>
				{#if unread && i}
					<!-- the unread dot marks this one read without opening it -->
					<button class="absolute right-1.5 bottom-0.5 grid size-6 place-items-center rounded-md hover:bg-hover max-md:size-9" aria-label="Mark {last.key} read" title="{unread} unread: mark read" onclick={() => look(i)}><span class="size-1.5 rounded-full bg-accent"></span></button>
				{/if}
			</div>
		{/each}
	</div>
{/if}
