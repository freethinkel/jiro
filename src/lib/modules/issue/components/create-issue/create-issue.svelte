<script lang="ts" module>
	import { kept } from '#lib/shared/helpers/ui.ts';

	// what the last issue was created in: the project, and the type per project
	const lastProject = kept('create.project', '');
	const lastTypes = kept<Record<string, string>>('create.types', {});
</script>

<script lang="ts">
	import { toAdf, type Pm } from '#lib/shared/jira/adf.ts';
	import type { Box } from '#lib/shared/helpers/ui.ts';
	import type { User } from '#lib/shared/jira/api.ts';
	import { Avatar } from '#lib/shared/components/avatar/index.ts';
	import { JiraIcon } from '#lib/shared/components/jira-icon/index.ts';
	import { Picker } from '#lib/shared/components/picker/index.ts';
	import { Editor } from '#lib/shared/components/editor/index.ts';
	import { change, editor, type Opt } from '#lib/shared/jira/fields.ts';
	import { create, createFields, findPeople, issues, issueTypes, people, searchPeople, type Editable } from '#lib/modules/issue/model/index.ts';
	import { me } from '#lib/modules/session/model/index.ts';
	import { projects } from '#lib/modules/views/model/index.ts';

	let {
		project: wanted,
		into,
		parent,
		onclose,
		oncreated
	}: {
		/** The project to start in: the view's or the open issue's. */ project?: string;
		/** The board column it goes to once created, to say so. */ into?: string;
		/** A sub-issue of this one: in its project, a sub-task type first. */ parent?: string;
		onclose: () => void;
		oncreated: (key: string) => void;
	} = $props();

	// the fields this form has itself; the create screen's other required fields follow them
	const OWN = ['project', 'issuetype', 'summary', 'description', 'reporter', 'parent', 'assignee', 'priority', 'labels'];

	const rich = $derived($me?.kind === 'cloud');
	let dialog = $state<HTMLDialogElement>();
	// svelte-ignore state_referenced_locally
	let project = $state((parent && $issues[parent]?.project.key) || wanted || lastProject.get());
	let types = $state<Opt[]>([]);
	let type = $state('');
	let summary = $state('');
	let doc = $state<Pm>();
	let draft = $state('');
	let fields = $state<Record<string, Editable>>({});
	/** The other required fields' values, as their controls give them. */
	let extra = $state<Record<string, string>>({});
	// Assignee, priority, labels: set as the issue page sets them, by pickers, when the create screen has them
	let assignee = $state<User | null>(null);
	let priority = $state<Opt | null>(null);
	let labels = $state<string[]>([]);
	/** Other required fields of people or labels, by field id: picked the same way. */
	let picked = $state<Record<string, User | string[] | null>>({});
	// `id`: one of those fields, else the form's own
	let picking = $state<{ what: 'assignee' | 'priority' | 'labels'; id?: string; anchor: Box; owner: Element } | null>(null);
	const pick = (what: 'assignee' | 'priority' | 'labels', e: MouseEvent, id?: string) => {
		const el = e.currentTarget as Element;
		picking = picking?.owner === el ? null : { what, id, anchor: el.getBoundingClientRect(), owner: el };
	};
	const userOf = (id?: string) => (id ? ((picked[id] as User | null) ?? null) : assignee);
	const labelsOf = (id?: string) => (id ? ((picked[id] as string[]) ?? []) : labels);
	const setUser = (u: User | null, id?: string) => (id ? (picked[id] = u) : (assignee = u));
	const toggleLabel = (l: string, id?: string) => {
		const ls = labelsOf(id);
		const now = ls.includes(l) ? ls.filter((x) => x !== l) : [...ls, l];
		if (id) picked[id] = now;
		else labels = now;
	};
	const knownLabels = $derived([...new Set([...labels, ...Object.values(picked).flatMap((v) => (Array.isArray(v) ? v : [])), ...Object.values($issues).flatMap((i) => i.labels)])].sort());
	let error = $state('');
	let busy = $state(false);

	const required = $derived(Object.entries(fields).filter(([id, f]) => f.required && !OWN.includes(id)));

	$effect(() => {
		dialog?.showModal();
	});
	$effect(() => {
		if (!project) project = $projects[0]?.id.slice(2) ?? '';
	});
	// the project's issue types, the last one used there first
	$effect(() => {
		const p = project;
		if (!p) return;
		types = [];
		issueTypes(p, !!parent).then(
			(t) => {
				if (p !== project) return;
				types = t;
				// a sub-issue: the first type, a sub-task one
				type = (parent ? undefined : t.find((x) => x.id === lastTypes.get()[p])?.id) ?? t[0]?.id ?? '';
			},
			(e) => (error = e.message)
		);
	});
	$effect(() => {
		const [p, t] = [project, type];
		fields = {};
		if (p && t)
			createFields(p, t).then(
				(f) => {
					if (p !== project || t !== type) return;
					fields = f;
					// the default priority, as Jira would give it
					priority ??= f.priority?.options?.find((o) => o.name === 'Medium' || o.name === 'Normal') ?? null;
				},
				() => {}
			);
	});

	async function submit(e?: Event) {
		e?.preventDefault();
		if (busy || !summary.trim() || !project || !type) return;
		const body: Record<string, unknown> = { project: { key: project }, issuetype: { id: type }, summary: summary.trim() };
		const description = rich ? (doc ? toAdf(doc) : null) : draft.trim();
		if (description) body.description = description;
		if (parent) body.parent = { key: parent };
		if (assignee && fields.assignee) body.assignee = change.user(assignee, rich).body;
		if (priority && fields.priority) body.priority = { id: priority.id };
		if (labels.length && fields.labels) body.labels = labels;
		for (const [id, f] of required) {
			const v = extra[id] ?? '';
			const kind = editor(f.schema);
			const opt = f.options?.find((o) => o.id === v) ?? null;
			if (kind === 'user') body[id] = change.user(userOf(id), rich).body;
			else if (kind === 'labels') body[id] = change.labels(labelsOf(id)).body;
			else if (kind === 'option') body[id] = change.option(opt).body;
			else if (kind === 'options') body[id] = change.options(opt ? [opt] : []).body;
			else if (kind === 'date' || kind === 'number' || kind === 'text') body[id] = change[kind](v).body;
		}
		busy = true;
		error = '';
		try {
			const key = await create(body);
			if (!parent) {
				lastProject.set(project);
				lastTypes.set({ ...lastTypes.get(), [project]: type });
			}
			oncreated(key);
			dialog?.close();
		} catch (e) {
			// the form stays as typed: Jira's reason, and another try
			error = (e as Error).message;
		} finally {
			busy = false;
		}
	}

	const control = 'h-control rounded-md border bg-card px-2 text-text';
</script>

<dialog
	bind:this={dialog}
	class="m-auto mt-[10vh] max-h-[80vh] w-170 max-w-[calc(100vw-2rem)] flex-col overflow-hidden rounded-xl border bg-surface p-0 max-md:m-0 max-md:h-dvh max-md:max-h-none max-md:w-full max-md:max-w-none max-md:rounded-none max-md:border-0 max-md:pt-[env(safe-area-inset-top)] max-md:pb-[env(safe-area-inset-bottom)] text-text shadow-2xl backdrop:bg-black/30 open:flex"
	aria-label="New issue"
	{onclose}
>
	<form class="flex min-h-0 flex-1 flex-col" onsubmit={submit}>
		<div class="flex shrink-0 items-center gap-2 px-4 pt-3">
			<select class={control} aria-label="Project" bind:value={project} disabled={!!parent}>
				{#each $projects as p (p.id)}<option value={p.id.slice(2)}>{p.name}</option>{/each}
				{#if project && !$projects.some((p) => p.id.slice(2) === project)}<option value={project}>{project}</option>{/if}
			</select>
			<select class={control} aria-label="Type" bind:value={type} disabled={!types.length}>
				{#each types as t (t.id)}<option value={t.id}>{t.name}</option>{/each}
			</select>
			<span class="ml-auto truncate text-small text-text-faint">{#if parent}Sub-issue of <span class="text-text-muted">{parent}</span>{:else}New issue{#if into}{' '}in <span class="text-text-muted">{into}</span>{/if}{/if}</span>
		</div>
		<div class="flex min-h-0 flex-1 flex-col gap-1 overflow-y-auto px-4 py-3">
			<!-- svelte-ignore a11y_autofocus -->
			<input class="bg-transparent py-1 text-[1.125rem] font-medium outline-none placeholder:text-text-faint" placeholder="Issue title" aria-label="Title" autofocus bind:value={summary} required onkeydown={(e) => e.key === 'Enter' && (e.preventDefault(), (e.metaKey || e.ctrlKey) && submit())} />
			{#if rich}
				<Editor class="min-h-24 py-1" content={{ type: 'doc', content: [{ type: 'paragraph' }] }} bind:doc people={findPeople} placeholder="Add description…" onsubmit={submit} />
			{:else}
				<textarea
					class="field-sizing-content min-h-24 resize-none bg-transparent py-1 outline-none placeholder:text-text-faint"
					placeholder="Add description…"
					aria-label="Description"
					bind:value={draft}
					onkeydown={(e) => e.key === 'Enter' && (e.metaKey || e.ctrlKey) && submit(e)}
				></textarea>
			{/if}
			{#if fields.assignee || fields.priority || fields.labels}
				<!-- Linear's chips under the text: each a picker -->
				<div class="mt-1 flex flex-wrap gap-1.5">
					{#if fields.assignee}
						<button type="button" class="flex h-control items-center gap-1.5 rounded-md border px-2 text-control hover:bg-hover" onclick={(e) => pick('assignee', e)}>
							<Avatar user={assignee} />{assignee?.name ?? 'Assignee'}
						</button>
					{/if}
					{#if fields.priority}
						<button type="button" class="flex h-control items-center gap-1.5 rounded-md border px-2 text-control hover:bg-hover" onclick={(e) => pick('priority', e)}>
							{#if priority}<JiraIcon url={priority.icon} title="" />{/if}{priority?.name ?? 'Priority'}
						</button>
					{/if}
					{#if fields.labels}
						<button type="button" class="flex h-control max-w-full items-center gap-1.5 rounded-md border px-2 text-control hover:bg-hover" onclick={(e) => pick('labels', e)}>
							<span class="truncate">{labels.length ? labels.join(', ') : 'Labels'}</span>
						</button>
					{/if}
				</div>
			{/if}
			{#if required.length}
				<!-- what the project's create screen won't go without -->
				<div class="mt-2 grid grid-cols-[8rem_minmax(0,1fr)] items-center gap-x-3 gap-y-2 border-t pt-3">
					{#each required as [id, f] (id)}
						{@const kind = editor(f.schema)}
						<label class="truncate text-small text-text-muted" for="new-{id}" title={f.name}>{f.name}</label>
						{#if kind === 'option' || kind === 'options'}
							<select id="new-{id}" class={control} bind:value={extra[id]} required>
								<option value=""></option>
								{#each f.options ?? [] as o (o.id)}<option value={o.id}>{o.name}</option>{/each}
							</select>
						{:else if kind === 'date' || kind === 'number' || kind === 'text'}
							<input id="new-{id}" class={control} type={kind} step="any" bind:value={extra[id]} required />
						{:else if kind === 'user'}
							<button id="new-{id}" type="button" class="flex h-control items-center gap-1.5 justify-self-start rounded-md border px-2 text-control hover:bg-hover" onclick={(e) => pick('assignee', e, id)}>
								<Avatar user={userOf(id)} />{userOf(id)?.name ?? 'Pick someone'}
							</button>
						{:else if kind === 'labels'}
							<button id="new-{id}" type="button" class="flex h-control max-w-full items-center justify-self-start rounded-md border px-2 text-control hover:bg-hover" onclick={(e) => pick('labels', e, id)}>
								<span class="truncate">{labelsOf(id).join(', ') || 'Pick labels'}</span>
							</button>
						{:else}
							<!-- ponytail: Jira's special fields (teams, sprints, cascades) aren't set here; Jira says so if it minds -->
							<span id="new-{id}" class="text-small text-text-faint">Set it in Jira after creating</span>
						{/if}
					{/each}
				</div>
			{/if}
		</div>
		<div class="flex shrink-0 items-center gap-3 border-t px-4 py-2.5">
			{#if error}<p class="min-w-0 flex-1 text-small break-words text-danger" role="alert">{error}</p>{:else}<span class="flex-1"></span>{/if}
			<button type="button" class="h-control rounded-md border px-3 hover:bg-hover" onclick={() => dialog?.close()}>Cancel</button>
			<button class="h-control rounded-md bg-accent px-3 text-on-accent hover:opacity-90 disabled:opacity-50" disabled={busy || !summary.trim() || !type} title="⌘↩">{busy ? 'Creating…' : 'Create issue'}</button>
		</div>
	</form>

	<!-- inside the dialog: a modal one makes the rest of the page inert -->
	{#if picking?.what === 'assignee'}
		<Picker
			anchor={picking.anchor}
			owner={picking.owner}
			current={userOf(picking.id)?.id ?? '-'}
			options={[{ id: '-', label: 'No assignee', value: null as User | null }, ...$people.map((u) => ({ id: u.id, label: u.name, value: u as User | null }))]}
			placeholder="Assign to…"
			onquery={searchPeople}
			onpick={(u: User | null) => setUser(u, picking?.id)}
			onclose={() => (picking = null)}
		>
			{#snippet icon(u: User | null)}<Avatar user={u} />{/snippet}
		</Picker>
	{:else if picking?.what === 'priority'}
		<Picker anchor={picking.anchor} owner={picking.owner} current={priority?.id} options={(fields.priority?.options ?? []).map((o) => ({ id: o.id, label: o.name, value: o }))} placeholder="Priority…" onpick={(o: Opt) => (priority = o)} onclose={() => (picking = null)}>
			{#snippet icon(o: Opt)}<JiraIcon url={o.icon} title="" />{/snippet}
		</Picker>
	{:else if picking?.what === 'labels'}
		<Picker
			anchor={picking.anchor}
			owner={picking.owner}
			multi
			current={labelsOf(picking.id)}
			options={knownLabels.map((l) => ({ id: l, label: l, value: l }))}
			placeholder="Labels…"
			create={(q) => ({ id: q, label: `Add “${q.replace(/\s+/g, '-')}”`, value: q.replace(/\s+/g, '-') })}
			onpick={(l: string) => toggleLabel(l, picking?.id)}
			onclose={() => (picking = null)}
		/>
	{/if}
</dialog>
