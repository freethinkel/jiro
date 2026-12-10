<script lang="ts">
	import ChevronRight from '@lucide/svelte/icons/chevron-right';
	import CircleDashed from '@lucide/svelte/icons/circle-dashed';
	import Shapes from '@lucide/svelte/icons/shapes';
	import Tag from '@lucide/svelte/icons/tag';
	import UserIcon from '@lucide/svelte/icons/user';
	import Users from '@lucide/svelte/icons/users';
	import X from '@lucide/svelte/icons/x';
	import { StatusIcon } from '#lib/modules/issue/components/status-icon/index.ts';
	import { me } from '#lib/modules/session/model/session.model.ts';
	import { choose, setFacets } from '#lib/modules/views/model/display.model.ts';
	import { teamField } from '#lib/modules/views/model/views.model.ts';
	import { choices } from '#lib/modules/issue/model/issue.model.ts';
	import { Avatar } from '#lib/shared/components/avatar/index.ts';
	import { JiraIcon } from '#lib/shared/components/jira-icon/index.ts';
	import { Picker } from '#lib/shared/components/picker/index.ts';
	import { color, type Box } from '#lib/shared/helpers/ui.ts';
	import type { Cat, Issue, User } from '#lib/shared/jira/api.ts';

	// Filter, Linear's way: the kinds first (Assignee, Status, Type, Labels, Team), each opening its values; typing at the top
	// searches every value at once ("Ann", "In Review")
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

	type Kind = 'person' | 's' | 't' | 'l' | 'm';
	/** An entry: clear all, a kind to open, a person, or a status, type, label or team. */
	type F = { kind: 'clear' } | { kind: 'open'; to: Kind } | { kind: 'person'; id: string; user: User | null } | { kind: 'facet'; id: string; cat?: Cat; icon?: string };
	type Option = { id: string; label: string; value: F };

	const KINDS: Array<[Kind, string]> = [
		['person', 'Assignee'],
		['s', 'Status'],
		['t', 'Type'],
		['l', 'Labels'],
		['m', 'Team']
	];

	/** The kind open, or null for the kinds. */
	let open = $state<Kind | null>(null);
	let query = $state('');

	/** Each value of `of(issue)` with how many issues have it, in first-seen order. */
	function tally<K>(of: (i: Issue) => K[]) {
		const n = new Map<K, number>();
		for (const i of all) for (const k of of(i)) n.set(k, (n.get(k) ?? 0) + 1);
		return [...n];
	}
	const facet = (id: string, label: string, n: number, extra: { cat?: Cat; icon?: string } = {}): Option => ({ id, label: `${label} · ${n}`, value: { kind: 'facet', id, ...extra } });

	const cats = $derived(new Map(all.map((i) => [i.status.name, i.status.cat])));
	const typeIcons = $derived(new Map(all.map((i) => [i.type, i.typeIcon])));
	// a team's avatar, as its picker last had it
	const teamIcons = $derived(new Map(($teamField ? ($choices[$teamField] ?? []) : []).map((t) => [t.name, t.icon])));
	const values = $derived<Record<Kind, Option[]>>({
		person: persons.map((p) => ({ id: `p:${p.id}`, label: `${p.user?.name ?? 'Unassigned'}${p.id === $me?.user.id ? ' (me)' : ''} · ${p.count}`, value: { kind: 'person', id: p.id, user: p.user } })),
		s: tally((i) => [i.status.name]).map(([s, n]) => facet(`s:${s}`, s, n, { cat: cats.get(s) })),
		t: tally((i) => [i.type]).map(([t, n]) => facet(`t:${t}`, t, n, { icon: typeIcons.get(t) })),
		l: tally((i) => i.labels)
			.sort(([a], [b]) => a.localeCompare(b))
			.map(([l, n]) => facet(`l:${l}`, l, n)),
		m: tally((i) => (i.team ? [i.team] : [])).map(([t, n]) => facet(`m:${t}`, t, n, { icon: teamIcons.get(t) }))
	});
	const picked = (k: Kind) => (k === 'person' ? chosen.length : facets.filter((f) => f.startsWith(`${k}:`)).length);

	const options = $derived.by((): Option[] => {
		if (open) return values[open];
		const kinds = KINDS.filter(([k]) => values[k].length).map(([k, name]): Option => ({ id: `k:${k}`, label: picked(k) ? `${name} · ${picked(k)} selected` : name, value: { kind: 'open', to: k } }));
		const clear: Option[] = chosen.length + facets.length ? [{ id: '*', label: 'Clear filters', value: { kind: 'clear' } }] : [];
		// typed at the top: the kinds and every value, the picker keeps the ones that match
		return query.trim() ? [...kinds, ...KINDS.flatMap(([k]) => values[k])] : [...clear, ...kinds];
	});

	function go(to: Kind | null) {
		open = to;
		query = '';
	}

	function pick(f: F) {
		if (f.kind === 'open') go(f.to);
		else if (f.kind === 'clear') {
			choose(view, []);
			setFacets(view, []);
		} else if (f.kind === 'person') choose(view, chosen.includes(f.id) ? chosen.filter((id) => id !== f.id) : [...chosen, f.id]);
		else setFacets(view, facets.includes(f.id) ? facets.filter((x) => x !== f.id) : [...facets, f.id]);
	}
</script>

<!-- a new picker per level: its query, highlight and place start over -->
{#key open}
	<Picker
		{anchor}
		{owner}
		multi
		{options}
		current={[...chosen.map((id) => `p:${id}`), ...facets]}
		placeholder={open ? `${KINDS.find(([k]) => k === open)![1]}…` : 'Filter…'}
		onquery={(q) => (query = q)}
		onpick={pick}
		onback={open ? () => go(null) : undefined}
		{onclose}
	>
		{#snippet icon(f: F)}
			{#if f.kind === 'clear'}<X class="size-4 text-text-muted" />
			{:else if f.kind === 'open'}
				{@const Icon = { person: UserIcon, s: CircleDashed, t: Shapes, l: Tag, m: Users }[f.to]}
				<Icon class="size-icon text-text-muted" />
			{:else if f.kind === 'person'}<Avatar user={f.user} />
			{:else if f.cat}<StatusIcon cat={f.cat} />
			{:else if f.id.startsWith('t:')}<span class="grid size-4 place-items-center"><JiraIcon url={f.icon} title="" /></span>
			{:else if f.id.startsWith('m:')}<span class="grid size-4 place-items-center">{#if f.icon}<JiraIcon url={f.icon} title="" />{:else}<Users class="size-icon-sm text-text-muted" />{/if}</span>
			{:else}<span class="grid size-4 place-items-center"><span class="size-2 rounded-full" style:background={color(f.id.slice(2))}></span></span>{/if}
		{/snippet}
		{#snippet trail(f: F)}
			{#if f.kind === 'open'}<ChevronRight class="size-icon-sm text-text-faint" />{/if}
		{/snippet}
	</Picker>
{/key}
