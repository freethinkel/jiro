<script lang="ts" module>
	import { kept } from '#lib/shared/helpers/ui.ts';

	// what the last issue was created in: the project, and the type per project
	const lastProject = kept('create.project', '');
	const lastTypes = kept<Record<string, string>>('create.types', {});
</script>

<script lang="ts">
	import { toAdf, toPm, type Adf, type Pm } from '#lib/shared/jira/adf.ts';
	import type { Box } from '#lib/shared/helpers/ui.ts';
	import type { Issue, User } from '#lib/shared/jira/api.ts';
	import { Avatar } from '#lib/shared/components/avatar/index.ts';
	import { JiraIcon } from '#lib/shared/components/jira-icon/index.ts';
	import { Picker } from '#lib/shared/components/picker/index.ts';
	import { Editor } from '#lib/shared/components/editor/index.ts';
	import { change, type Opt } from '#lib/shared/jira/fields.ts';
	import { create, createFields, findPeople, issues, issueTypes, people, searchPeople, type Editable } from '#lib/modules/issue/model/index.ts';
	import { FieldForm } from '#lib/modules/issue/components/field-form/index.ts';
	import { me } from '#lib/modules/session/model/index.ts';
	import { projects } from '#lib/modules/views/model/index.ts';

	let {
		project: wanted,
		into,
		parent,
		from,
		onclose,
		oncreated
	}: {
		/** The project to start in: the view's or the open issue's. */ project?: string;
		/** The board column it goes to once created, to say so. */ into?: string;
		/** A sub-issue of this one: in its project, a sub-task type first. */ parent?: string;
		/**
		 * A clone of this issue: its project and type, its text, assignee, priority and labels to start with; a sub-task's
		 * clone is under the same parent. ponytail: not its files, nor its other fields
		 */
		from?: Issue;
		onclose: () => void;
		oncreated: (key: string) => void;
	} = $props();

	// the fields this form has itself; the create screen's other required fields follow them
	const OWN = ['project', 'issuetype', 'summary', 'description', 'reporter', 'parent', 'assignee', 'priority', 'labels'];

	const rich = $derived($me?.kind === 'cloud');
	let dialog = $state<HTMLDialogElement>();
	// svelte-ignore state_referenced_locally
	let project = $state((parent && $issues[parent]?.project.key) || from?.project.key || wanted || lastProject.get());
	let types = $state<Opt[]>([]);
	let type = $state('');
	// svelte-ignore state_referenced_locally
	let summary = $state(from ? `CLONE - ${from.summary}` : '');
	let doc = $state<Pm>();
	// svelte-ignore state_referenced_locally
	let draft = $state(typeof from?.description === 'string' ? from.description : '');
	// svelte-ignore state_referenced_locally
	const start: Pm = (from?.description && typeof from.description === 'object' && toPm(from.description as Adf, from.attachments)) || { type: 'doc', content: [{ type: 'paragraph' }] };
	let fields = $state<Record<string, Editable>>({});
	/** The create screen's other required fields, with their controls. */
	let others = $state<ReturnType<typeof FieldForm>>();
	// Assignee, priority, labels: set as the issue page sets them, by pickers, when the create screen has them
	// svelte-ignore state_referenced_locally
	let assignee = $state<User | null>(from?.assignee ?? null);
	let priority = $state<Opt | null>(null);
	// svelte-ignore state_referenced_locally
	let labels = $state<string[]>(from?.labels ?? []);
	let picking = $state<{ what: 'assignee' | 'priority' | 'labels'; anchor: Box; owner: Element } | null>(null);
	const pick = (what: 'assignee' | 'priority' | 'labels', e: MouseEvent) => {
		const el = e.currentTarget as Element;
		picking = picking?.owner === el ? null : { what, anchor: el.getBoundingClientRect(), owner: el };
	};
	const toggleLabel = (l: string) => (labels = labels.includes(l) ? labels.filter((x) => x !== l) : [...labels, l]);
	const knownLabels = $derived([...new Set([...labels, ...Object.values($issues).flatMap((i) => i.labels)])].sort());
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
				// a clone: the original's type; a sub-issue: the first type, a sub-task one
				type = (from && t.find((x) => x.name === from.type)?.id) ?? (parent ? undefined : t.find((x) => x.id === lastTypes.get()[p])?.id) ?? t[0]?.id ?? '';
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
					// the original's, or the default priority, as Jira would give it
					priority ??= f.priority?.options?.find((o) => (from?.priority ? o.name === from.priority : o.name === 'Medium' || o.name === 'Normal')) ?? null;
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
		Object.assign(body, others?.body());
		busy = true;
		error = '';
		try {
			const key = await create(body);
			if (!parent && !from) {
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
			<span class="ml-auto truncate text-small text-text-faint">{#if from}Clone of <span class="text-text-muted">{from.key}</span>{:else if parent}Sub-issue of <span class="text-text-muted">{parent}</span>{:else}New issue{#if into}{' '}in <span class="text-text-muted">{into}</span>{/if}{/if}</span>
		</div>
		<div class="flex min-h-0 flex-1 flex-col gap-1 overflow-y-auto px-4 py-3">
			<!-- svelte-ignore a11y_autofocus -->
			<input class="bg-transparent py-1 text-[1.125rem] font-medium outline-none placeholder:text-text-faint" placeholder="Issue title" aria-label="Title" autofocus bind:value={summary} required onkeydown={(e) => e.key === 'Enter' && (e.preventDefault(), (e.metaKey || e.ctrlKey) && submit())} />
			{#if rich}
				<Editor class="min-h-24 py-1" content={start} bind:doc people={findPeople} placeholder="Add description…" onsubmit={submit} />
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
				<FieldForm bind:this={others} fields={required} prefix="new" class="mt-2 border-t pt-3" />
			{/if}
		</div>
		<!-- a phone has them on top, as iOS's sheets do: at the bottom its keyboard covers them -->
		<div class="flex shrink-0 items-center gap-3 border-t px-4 py-2.5 max-md:order-first max-md:border-t-0 max-md:border-b max-md:py-1.5">
			{#if error}<p class="min-w-0 flex-1 text-small break-words text-danger" role="alert">{error}</p>{:else}<span class="flex-1"></span>{/if}
			<button type="button" class="h-control rounded-md border px-3 hover:bg-hover max-md:order-first max-md:-ml-3 max-md:border-0 max-md:text-text-muted" onclick={() => dialog?.close()}>Cancel</button>
			<button class="h-control rounded-md bg-accent px-3 text-on-accent hover:opacity-90 disabled:opacity-50" disabled={busy || !summary.trim() || !type} title="⌘↩">{busy ? 'Creating…' : 'Create issue'}</button>
		</div>
	</form>

	<!-- inside the dialog: a modal one makes the rest of the page inert -->
	{#if picking?.what === 'assignee'}
		<Picker
			anchor={picking.anchor}
			owner={picking.owner}
			current={assignee?.id ?? '-'}
			options={[{ id: '-', label: 'No assignee', value: null as User | null }, ...$people.map((u) => ({ id: u.id, label: u.name, value: u as User | null }))]}
			placeholder="Assign to…"
			onquery={searchPeople}
			onpick={(u: User | null) => (assignee = u)}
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
			current={labels}
			options={knownLabels.map((l) => ({ id: l, label: l, value: l }))}
			placeholder="Labels…"
			create={(q) => ({ id: q, label: `Add “${q.replace(/\s+/g, '-')}”`, value: q.replace(/\s+/g, '-') })}
			onpick={(l: string) => toggleLabel(l)}
			onclose={() => (picking = null)}
		/>
	{/if}
</dialog>
