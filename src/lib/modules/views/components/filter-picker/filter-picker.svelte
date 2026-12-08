<script lang="ts">
	import Tag from '@lucide/svelte/icons/tag';
	import Users from '@lucide/svelte/icons/users';
	import { StatusIcon } from '#lib/modules/issue/components/status-icon/index.ts';
	import { me } from '#lib/modules/session/model/session.model.ts';
	import { choose, setFacets } from '#lib/modules/views/model/display.model.ts';
	import { Avatar } from '#lib/shared/components/avatar/index.ts';
	import { JiraIcon } from '#lib/shared/components/jira-icon/index.ts';
	import { Picker } from '#lib/shared/components/picker/index.ts';
	import type { Box } from '#lib/shared/helpers/ui.ts';
	import type { Cat, Issue, User } from '#lib/shared/jira/api.ts';

	// Filter: one searchable list for every kind: "Ann", "In Review", "Bug", "frontend"
	let {
		anchor,
		owner,
		view,
		all,
		persons,
		chosen,
		facets,
		onclose
	}: {
		anchor: Box;
		owner: Element;
		/** The view's id. */
		view: string;
		/** The view's issues, before the filter. */
		all: Issue[];
		persons: Array<{ id: string; user: User | null; count: number }>;
		chosen: string[];
		facets: string[];
		onclose: () => void;
	} = $props();

	/** An entry: clear all, a person, or a status, type or label. */
	type F = { kind: 'clear' } | { kind: 'person'; id: string; user: User | null } | { kind: 'facet'; id: string; cat?: Cat; icon?: string };

	const statuses = $derived([...new Map(all.map((i) => [i.status.name, i.status])).values()]);
	const types = $derived([...new Map(all.map((i) => [i.type, i.typeIcon])).entries()]);
	const labels = $derived([...new Set(all.flatMap((i) => i.labels))].sort());

	function pick(f: F) {
		if (f.kind === 'clear') {
			choose(view, []);
			setFacets(view, []);
		} else if (f.kind === 'person') choose(view, chosen.includes(f.id) ? chosen.filter((id) => id !== f.id) : [...chosen, f.id]);
		else setFacets(view, facets.includes(f.id) ? facets.filter((x) => x !== f.id) : [...facets, f.id]);
	}
</script>

<Picker
	{anchor}
	{owner}
	multi
	options={[
		{ id: '*', label: 'Everyone, no filter', value: { kind: 'clear' } as F },
		...persons.map((p) => ({ id: `p:${p.id}`, label: `${p.user?.name ?? 'Unassigned'}${p.id === $me?.user.id ? ' (me)' : ''} · ${p.count}`, value: { kind: 'person', id: p.id, user: p.user } as F })),
		...statuses.map((s) => ({ id: `s:${s.name}`, label: s.name, value: { kind: 'facet', id: `s:${s.name}`, cat: s.cat } as F })),
		...types.map(([t, icon]) => ({ id: `t:${t}`, label: t, value: { kind: 'facet', id: `t:${t}`, icon } as F })),
		...labels.map((l) => ({ id: `l:${l}`, label: l, value: { kind: 'facet', id: `l:${l}` } as F }))
	]}
	current={chosen.length + facets.length ? [...chosen.map((id) => `p:${id}`), ...facets] : ['*']}
	placeholder="Filter by person, status, type, label…"
	onpick={pick}
	{onclose}
>
	{#snippet icon(f: F)}
		{#if f.kind === 'person'}<Avatar user={f.user} />{:else if f.kind === 'clear'}<Users class="size-4 text-text-muted" />{:else if f.cat}<StatusIcon cat={f.cat} />{:else if f.id.startsWith('t:')}<span class="grid size-4 place-items-center"><JiraIcon url={f.icon} title="" /></span>{:else}<Tag class="size-3.5 text-text-muted" />{/if}
	{/snippet}
</Picker>
