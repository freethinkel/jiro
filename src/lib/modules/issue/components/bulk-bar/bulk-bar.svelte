<script lang="ts">
	import X from '@lucide/svelte/icons/x';
	import { assign, each, editable, issues, people, searchPeople, moveToStatus, prioritize, setLabels, transitionsOf } from '#lib/modules/issue/model/index.ts';
	import { me } from '#lib/modules/session/model/index.ts';
	import { Avatar } from '#lib/shared/components/avatar/index.ts';
	import { JiraIcon } from '#lib/shared/components/jira-icon/index.ts';
	import { Picker } from '#lib/shared/components/picker/index.ts';
	import { StatusIcon } from '#lib/modules/issue/components/status-icon/index.ts';
	import type { Box } from '#lib/shared/helpers/ui.ts';
	import type { Status, User } from '#lib/shared/jira/api.ts';
	import type { Opt } from '#lib/shared/jira/fields.ts';

	// the issues marked in a list (⌘-click, ⇧-click, X), and what to do to all of them at once
	let { keys, onclear, onerror }: { keys: string[]; onclear: () => void; onerror: (e: unknown) => void } = $props();

	type What = 'status' | 'assignee' | 'priority' | 'labels';
	let open = $state<{ what: What; anchor: Box; owner: Element } | null>(null);
	let statuses = $state<Status[] | null>(null);
	let priorities = $state<Opt[]>([]);

	const all = $derived(keys.map((k) => $issues[k]).filter(Boolean));
	// a label is on when every marked issue has it
	const labels = $derived([...new Set(Object.values($issues).flatMap((i) => i.labels))].sort());
	const common = $derived(labels.filter((l) => all.every((i) => i.labels.includes(l))));

	function show(what: What, e: MouseEvent) {
		const el = e.currentTarget as Element;
		if (open?.owner === el) return void (open = null);
		open = { what, anchor: el.getBoundingClientRect(), owner: el };
		if (what === 'status') {
			// the statuses any of them can go to: their transitions, fetched for those never opened
			statuses = null;
			const found = new Map<string, Status>();
			each(keys, async (k) => (await transitionsOf(k)).forEach((t) => found.set(t.to.name, t.to))).then(() => (statuses = [...found.values()]));
		}
		if (what === 'priority' && all[0]) editable(all[0]).then((e) => (priorities = e.priority?.options ?? []), onerror);
	}

	/** Does it to every marked issue; one notice of what Jira refused. */
	const run = (fn: (key: string) => Promise<unknown>) => each([...keys], fn).then((failed) => failed && onerror(new Error(failed)));

	function toggleLabel(l: string) {
		const on = common.includes(l);
		run((k) => {
			const now = $issues[k].labels;
			return on ? setLabels(k, now.filter((x) => x !== l)) : now.includes(l) ? Promise.resolve() : setLabels(k, [...now, l]);
		});
	}

	const btn = 'h-control shrink-0 rounded-inner px-2 text-control text-text-muted hover:bg-hover hover:text-text';
</script>

<div class="fixed bottom-[calc(1rem+var(--page-bottom)+var(--tab-bar))] left-1/2 z-30 flex max-w-[calc(100vw-2rem)] -translate-x-1/2 items-center gap-1 overflow-x-auto rounded-lg border bg-card p-1 shadow-xl [scrollbar-width:none]" role="toolbar" aria-label="Marked issues">
	<span class="shrink-0 px-2 text-control text-text tabular-nums">{keys.length} marked</span>
	<button class={btn} onclick={(e) => show('status', e)}>Status</button>
	<button class={btn} onclick={(e) => show('assignee', e)}>Assignee</button>
	<button class={btn} onclick={(e) => show('priority', e)}>Priority</button>
	<button class={btn} onclick={(e) => show('labels', e)}>Labels</button>
	{#if $me}<button class={btn} onclick={() => run((k) => assign(k, $me.user))}>Assign to me</button>{/if}
	<button class="grid size-control shrink-0 place-items-center rounded-inner text-text-faint hover:bg-hover hover:text-text" aria-label="Unmark all" title="Unmark all (Esc)" onclick={onclear}><X class="size-icon" /></button>
</div>

{#if open?.what === 'status'}
	<Picker anchor={open.anchor} owner={open.owner} options={(statuses ?? []).map((s) => ({ id: s.id, label: s.name, value: s }))} placeholder={statuses ? 'Move to…' : 'Loading statuses…'} onpick={(s: Status) => run((k) => ($issues[k]?.status.name === s.name ? Promise.resolve() : moveToStatus(k, s.name)))} onclose={() => (open = null)}>
		{#snippet icon(s: Status)}<StatusIcon cat={s.cat} name={s.name} />{/snippet}
	</Picker>
{:else if open?.what === 'assignee'}
	<Picker
		anchor={open.anchor}
		owner={open.owner}
		options={[{ id: '-', label: 'No assignee', value: null as User | null }, ...$people.map((u) => ({ id: u.id, label: u.name, value: u as User | null }))]}
		placeholder="Assign to…"
		onquery={searchPeople}
		onpick={(u: User | null) => run((k) => assign(k, u))}
		onclose={() => (open = null)}
	>
		{#snippet icon(u: User | null)}<Avatar user={u} />{/snippet}
	</Picker>
{:else if open?.what === 'priority'}
	<Picker anchor={open.anchor} owner={open.owner} options={priorities.map((p) => ({ id: p.id, label: p.name, value: p }))} placeholder="Priority…" onpick={(p: Opt) => run((k) => prioritize(k, p))} onclose={() => (open = null)}>
		{#snippet icon(p: Opt)}<JiraIcon url={p.icon} title="" />{/snippet}
	</Picker>
{:else if open?.what === 'labels'}
	<Picker
		anchor={open.anchor}
		owner={open.owner}
		multi
		current={common}
		options={labels.map((l) => ({ id: l, label: l, value: l }))}
		placeholder="Add or remove labels…"
		create={(q) => ({ id: q, label: `Add “${q.replace(/\s+/g, '-')}”`, value: q.replace(/\s+/g, '-') })}
		onpick={toggleLabel}
		onclose={() => (open = null)}
	/>
{/if}
