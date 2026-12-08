<script lang="ts">
	import ChevronDown from '@lucide/svelte/icons/chevron-down';
	import type { User } from '#lib/shared/jira/api.ts';
	import type { Box } from '#lib/shared/helpers/ui.ts';
	import { Picker } from '#lib/shared/components/picker/index.ts';
	import { findPeople, issues } from '#lib/modules/issue/model/index.ts';
	import { catalog, criteria, loadCatalog, searchFor, type Criteria } from '#lib/modules/views/model/index.ts';

	/** Search's JQL as the fields make it, shown under them. */
	let { jql }: { jql: string } = $props();

	type Field = keyof Criteria;
	const FIELDS: Array<[Field, string]> = [
		['project', 'Project'],
		['issuetype', 'Type'],
		['status', 'Status'],
		['assignee', 'Assignee'],
		['labels', 'Labels']
	];

	$effect(() => void loadCatalog());

	let open = $state<{ field: Field; anchor: Box; owner: Element } | null>(null);
	let found = $state<User[]>([]);
	const cached = $derived(Object.values($issues));

	// the site's values, and the cached issues' (offline, or labels, which Jira lists on Cloud only)
	const uniq = (o: Array<{ id: string; label: string; value: string }>) => [...new Map(o.map((x) => [x.id, x])).values()];
	const people = $derived(uniq([...cached.flatMap((i) => [i.assignee, i.reporter]), ...found].filter((u): u is User => !!u).map((u) => ({ id: u.id, label: u.name, value: u.id }))));
	const options = $derived<Record<Field, Array<{ id: string; label: string; value: string }>>>({
		project: uniq([...($catalog?.projects ?? []), ...cached.map((i) => i.project)].map((p) => ({ id: p.key, label: `${p.name} (${p.key})`, value: p.key }))),
		issuetype: uniq([...($catalog?.types ?? []), ...cached.map((i) => i.type)].map((t) => ({ id: t, label: t, value: t }))),
		status: uniq([...($catalog?.statuses ?? []), ...cached.map((i) => i.status)].map((s) => ({ id: s.name, label: s.name, value: s.name }))),
		assignee: [{ id: 'me', label: 'Me', value: 'me' }, { id: 'none', label: 'Unassigned', value: 'none' }, ...people],
		labels: uniq(cached.flatMap((i) => i.labels).map((l) => ({ id: l, label: l, value: l })))
	});

	const named = (f: Field, v: string) => options[f].find((o) => o.id === v)?.label ?? v;
	const chosen = (f: Field) => $criteria[f] ?? [];
	const any = $derived(Object.values($criteria).some((v) => v?.length));

	function toggle(f: Field, v: string) {
		const now = chosen(f);
		searchFor(undefined, { ...$criteria, [f]: now.includes(v) ? now.filter((x) => x !== v) : [...now, v] });
	}

	function show(f: Field, e: MouseEvent) {
		const owner = e.currentTarget as Element;
		open = open?.owner === owner ? null : { field: f, anchor: owner.getBoundingClientRect(), owner };
		if (f === 'assignee') findPeople('').then((u) => (found = u));
	}
</script>

<div class="flex flex-wrap items-center gap-1.5 px-3 pb-2">
	{#each FIELDS as [f, name] (f)}
		{@const values = chosen(f)}
		<button
			class="flex h-7 max-w-64 items-center gap-1 rounded-md border px-2 text-[0.75rem] {values.length ? 'bg-accent-tint text-text' : 'text-text-muted hover:bg-hover hover:text-text'}"
			aria-label={name}
			onclick={(e) => show(f, e)}
		>
			<span class="truncate">{name}{values.length ? `: ${values.map((v) => named(f, v)).join(', ')}` : ''}</span>
			<ChevronDown class="size-3 shrink-0 text-text-faint" />
		</button>
	{/each}
	{#if any}<button class="h-7 rounded-md px-2 text-[0.75rem] text-text-faint hover:bg-hover hover:text-text" onclick={() => searchFor(undefined, {})}>Clear</button>{/if}
	{#if jql}<code class="w-full truncate pt-0.5 font-mono text-[0.6875rem] text-text-faint select-all" title={jql}>{jql}</code>{/if}
</div>

{#if open}
	{@const f = open.field}
	<Picker
		anchor={open.anchor}
		owner={open.owner}
		options={options[f]}
		current={chosen(f)}
		multi
		placeholder="{FIELDS.find(([x]) => x === f)?.[1]}…"
		create={f === 'labels' ? (q) => ({ id: q, label: q, value: q }) : undefined}
		onquery={f === 'assignee' ? (q) => findPeople(q).then((u) => (found = u)) : undefined}
		onpick={(v: string) => toggle(f, v)}
		onclose={() => (open = null)}
	/>
{/if}
