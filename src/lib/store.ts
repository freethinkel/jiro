// What Jiro knows, as nanostores, kept in IndexedDB: the page renders from it at once and syncs with Jira behind it.
// Components read the stores as `$issues`, `$me`…; every change replaces the object, which IndexedDB stores as is.
import { atom, computed } from 'nanostores';
import * as db from './db.ts';
import { change, stats, type Change, type Meta, type Opt } from './fields.ts';
import { and, api, attachment, DETAIL, OWN, user, FIELDS, JiraError, normalize, search, stale, type Attachment, type Comment, type Issue, type Me, type Rich, type Transition, type User, type View } from './jira.ts';

export const BUILTIN: View[] = [
	{ id: 'mine', name: 'My issues', jql: 'assignee = currentUser() AND resolution = Unresolved ORDER BY updated DESC' },
	{ id: 'reported', name: 'Reported by me', jql: 'reporter = currentUser() AND resolution = Unresolved ORDER BY updated DESC' },
	{
		id: 'recent',
		name: 'Recently updated',
		jql: '(assignee = currentUser() OR reporter = currentUser() OR watcher = currentUser()) AND updated >= -14d ORDER BY updated DESC'
	}
];

const projectView = (key: string, name = key, avatar?: string): View => ({
	id: `p-${key}`,
	name,
	avatar,
	jql: `project = "${key}" AND resolution = Unresolved ORDER BY updated DESC`
});

/** A view's result as last synced: its issues in Jira's order. */
export type List = { keys: string[]; at: number };

// a view synced this recently is not asked again on focus or on opening it
const FRESH = 30_000;

export const ready = atom(false);
/** Who is signed in; null after signing out or when Jira refuses the session (the page then goes to /login). */
export const me = atom<Me | null>(null);
export const issues = atom<Record<string, Issue>>({});
export const lists = atom<Record<string, List>>({});
export const custom = atom<View[]>([]);
/** The user's favourite Jira filters, as views. */
export const filters = atom<View[]>([]);
/** The Jira boards of the projects the user's issues are in, favourites first. */
export const boards = atom<View[]>([]);
/** Ids of the views being synced now. */
export const syncing = atom<string[]>([]);
/** Per `project/type` (see metaKey): the fields its edit screen has and how its issues fill them. */
export const fieldMeta = atom<Record<string, Meta>>({});
/**
 * The `updated` of each issue when the user last looked at it, the last looked at last: an issue updated since is
 * unread, and the order is the palette's "recently opened".
 */
export const seen = atom<Record<string, string>>({});
/** The last sync's failure (offline, Jira down); cleared by the next one that works. */
export const error = atom('');

// the views kept warm: built-in, custom and favourite filters (boards can be many: synced when opened)
export const views = computed([custom, filters], (c, f) => [...BUILTIN, ...c, ...f]);
export const projects = computed(issues, (all) => {
	const seen = new Map<string, Issue['project']>();
	for (const i of Object.values(all)) seen.set(i.project.key, i.project);
	return [...seen.values()].map((p) => projectView(p.key, p.name, p.avatar)).sort((a, b) => a.name.localeCompare(b.name));
});

// bumped when an Issue gains fields: the delta sync never refetches an unchanged issue, so the cached ones are dropped
const SCHEMA = 5;

export async function load() {
	const [m, i, l, c, s, f, b, fm, sn, q] = await Promise.all([
		db.get<Me>('me'),
		db.get<Record<string, Issue>>('issues'),
		db.get<Record<string, List>>('lists'),
		db.get<View[]>('views'),
		db.get<number>('schema'),
		db.get<View[]>('filters'),
		db.get<View[]>('boards'),
		db.get<Record<string, Meta>>('fields'),
		db.get<Record<string, string>>('seen'),
		db.get<Pending[]>('queue')
	]);
	const current = s === SCHEMA;
	if (!current) db.set('schema', SCHEMA);
	me.set(m ?? null);
	issues.set((current && i) || {});
	lists.set((current && l) || {});
	custom.set(c ?? []);
	filters.set(f ?? []);
	boards.set(b ?? []);
	fieldMeta.set((current && fm) || {});
	seen.set(sn ?? {});
	queue.set(q ?? []);
	ready.set(true);
}

/** The view with that id among `lists` (a component passes `$views`, `$projects`, `$boards` to follow them). */
export const viewFor = (id: string, ...lists: Array<readonly View[]>): View =>
	(lists.length ? lists : [views.get(), projects.get(), boards.get()]).flat().find((v) => v.id === id) ??
	(id.startsWith('p-') ? projectView(id.slice(2)) : BUILTIN[0]);

/** The issues of a view, in its order. */
export const listed = (all: Record<string, Issue>, l: Record<string, List>, id: string): Issue[] => (l[id]?.keys ?? []).map((k) => all[k]).filter(Boolean);

const inflight = new Map<string, Promise<void>>();

/** Syncs a view unless it was synced in the last 30 s (`force`: anyway); one sync per view at a time. */
export function sync(view: View, force = false): Promise<void> {
	const at = lists.get()[view.id]?.at ?? 0;
	if (!me.get() || (!force && Date.now() - at < FRESH)) return Promise.resolve();
	let p = inflight.get(view.id);
	if (!p) {
		p = run(view).finally(() => inflight.delete(view.id));
		inflight.set(view.id, p);
	}
	return p;
}

/**
 * Asks Jira for the view's keys and update times only, then fetches in full just the issues that changed since the
 * cache got them: a quiet sync is one small request.
 */
async function run(view: View) {
	const kind = me.get()!.kind;
	syncing.set([...syncing.get(), view.id]);
	try {
		// the user's own changes first: what the sync fetches then has them
		await flush();
		if (view.board && !view.jql) view = await resolveBoard(view);
		// ponytail: a view stops at 1000 issues; page it in when a view needs more
		const light = await search(kind, view.jql, ['updated'], 1000);
		const keys = stale(issues.get(), light.map((r) => ({ key: r.key, updated: r.fields.updated })));
		const fresh: Record<string, Issue> = {};
		for (let i = 0; i < keys.length; i += 100) {
			for (const r of await search(kind, `key in (${keys.slice(i, i + 100).join(',')})`, FIELDS)) {
				// comments and transitions stay from the last time it was opened, until it is opened again
				fresh[r.key] = { ...issues.get()[r.key], ...normalize(r) };
			}
		}
		issues.set({ ...issues.get(), ...fresh });
		lists.set({ ...lists.get(), [view.id]: { keys: light.map((r) => r.key), at: Date.now() } });
		error.set('');
		db.set('issues', issues.get());
		db.set('lists', lists.get());
	} catch (e) {
		fail(e);
	} finally {
		syncing.set(syncing.get().filter((id) => id !== view.id));
	}
}

/** Syncs every view one after another, so switching to one shows it current; then looks for filters and boards. */
export async function warm() {
	for (const v of views.get()) await sync(v);
	await discover();
}

let discovered = 0;

/**
 * The user's favourite filters, and the boards of the projects their issues are in (favourites first). Once an hour:
 * they rarely change. A board keeps the JQL and columns it already resolved.
 * ponytail: boards come per project (50 each), not Jira's whole board list, which can be thousands in an org
 */
async function discover() {
	if (!me.get() || Date.now() - discovered < 3600_000) return;
	discovered = Date.now();
	try {
		// who the user is, again: a new name or avatar since signing in
		const m = me.get();
		const u = user(await api('GET', 'api/2/myself'));
		if (m && u) {
			me.set({ ...m, user: u });
			db.set('me', me.get());
		}
		const fav: any[] = await api('GET', 'api/2/filter/favourite');
		filters.set(fav.map((f) => ({ id: `f-${f.id}`, name: f.name, jql: f.jql })));
		db.set('filters', filters.get());

		const known = new Map(boards.get().map((b) => [b.id, b]));
		const found = new Map<string, View>();
		for (const p of projects.get().slice(0, 10)) {
			const r = await api('GET', `agile/1.0/board?projectKeyOrId=${encodeURIComponent(p.id.slice(2))}&maxResults=50`);
			for (const b of r.values) {
				const id = `b-${b.id}`;
				const old = known.get(id);
				found.set(id, { id, name: b.name, jql: old?.jql ?? '', avatar: b.location?.avatarURI, board: { id: b.id, type: b.type, favourite: b.favourite, columns: old?.board?.columns } });
			}
		}
		boards.set([...found.values()].sort((a, b) => Number(!!b.board!.favourite) - Number(!!a.board!.favourite) || a.name.localeCompare(b.name)));
		db.set('boards', boards.get());
	} catch (e) {
		// Server/DC without Jira Software has no agile API: no boards then, the rest goes on
		if (!(e instanceof JiraError && e.status === 404)) fail(e);
	}
}

/**
 * A board's JQL and columns from its configuration: its filter's JQL, narrowed by a Kanban board's sub-query, or to the
 * open sprints on a Scrum board (what its board page shows).
 */
async function resolveBoard(view: View): Promise<View> {
	const c = await api('GET', `agile/1.0/board/${view.board!.id}/configuration`);
	const f = await api('GET', `api/2/filter/${c.filter.id}`);
	let jql: string = f.jql;
	if (c.subQuery?.query) jql = and(jql, c.subQuery.query);
	if (view.board!.type === 'scrum') jql = and(jql, 'sprint in openSprints()');
	const columns = c.columnConfig.columns.filter((col: any) => col.statuses.length).map((col: any) => ({ name: col.name, statuses: col.statuses.map((s: any) => String(s.id)) }));
	const resolved = { ...view, jql, board: { ...view.board!, columns } };
	boards.set(boards.get().map((b) => (b.id === view.id ? resolved : b)));
	db.set('boards', boards.get());
	return resolved;
}

function fail(e: unknown) {
	// the session cookie is gone or Jira revoked the token: the stored `me` stays, so signing in to the same site keeps the cache
	if (e instanceof JiraError && e.status === 401) me.set(null);
	else error.set((e as Error).message);
}

function put(issue: Issue) {
	issues.set({ ...issues.get(), [issue.key]: issue });
	db.set('issues', issues.get());
}

// rich text (description, comments) goes through v3 on Cloud, where it is ADF; v2's wiki markup is all Server/DC has
const path = (key: string, rich = false) => `api/${rich && me.get()?.kind === 'cloud' ? 3 : 2}/issue/${encodeURIComponent(key)}`;

const opening = new Map<string, Promise<void>>();

/**
 * Fetches one issue with all its fields, comments, changes and the transitions its status allows; an epic (a type above
 * the base level) with its issues. Then learns its project's fields, at most once an hour. One fetch per issue at a time
 * (a prefetch and the opening share it); `fresh`: a new one anyway, after a change.
 */
export function open(key: string, fresh = false): Promise<void> {
	let p = fresh ? undefined : opening.get(key);
	if (!p) {
		p = fetchIssue(key).finally(() => opening.get(key) === p && opening.delete(key));
		opening.set(key, p);
	}
	return p;
}

async function fetchIssue(key: string) {
	try {
		await flush();
		// transitions cost Jira the most (about half of the whole answer's time): asked apart, with the changelog, so the
		// issue shows first and its status picker and changes follow
		const slow = api('GET', `${path(key)}?fields=status&expand=transitions,changelog`);
		slow.catch(() => {}); // awaited below; this only keeps an early failure from going unhandled
		const raw = await api('GET', `${path(key, true)}?fields=${DETAIL.join(',')}&expand=names,schema`);
		const cached = issues.get()[key];
		const issue = normalize(raw);
		// until the rest arrives: the last known changes, and transitions while the status is the same
		issue.history = cached?.history;
		if (cached?.status.id === issue.status.id) issue.transitions = cached.transitions;
		// an epic's issues come from a search below: the last ones meanwhile
		if (raw.fields.issuetype?.hierarchyLevel > 0) issue.subtasks = cached?.subtasks;
		put(issue);
		learn(issue);
		// ponytail: an epic's first 100 issues
		const kids = raw.fields.issuetype?.hierarchyLevel > 0 ? search(me.get()!.kind, `parent = ${key} ORDER BY created ASC`, FIELDS, 100) : null;
		const [late, children] = await Promise.all([slow, kids]);
		const full = normalize({ ...raw, changelog: late.changelog, transitions: late.transitions });
		const subtasks = children?.map((r) => {
			const c = normalize(r);
			return { key: c.key, summary: c.summary, status: c.status, type: c.type, typeIcon: c.typeIcon };
		});
		put({ ...issues.get()[key], history: full.history, transitions: full.transitions, ...(subtasks && { subtasks }) });
	} catch (e) {
		fail(e);
	}
}

export const metaKey = (i: Pick<Issue, 'project' | 'type'>) => `${i.project.key}/${i.type}`;
const learning = new Set<string>();

/**
 * The fields of the issue's project and type: which its edit screen has (Jira's word on what is a real property), and
 * how the last 60 days' issues of that type fill them. Kept as counts only, an hour: a few small requests per type.
 */
export async function learn(issue: Issue) {
	const id = metaKey(issue);
	const old = fieldMeta.get()[id];
	// meta from before stages were counted is learned again at once
	if ((old?.stages && Date.now() - old.at < 3600_000) || learning.has(id) || !me.get()) return;
	learning.add(id);
	try {
		const fields = Object.fromEntries(
			Object.entries(await editable(issue))
				.filter(([f]) => !OWN.has(f))
				.map(([f, x]) => [f, { name: x.name, schema: x.schema }])
		);
		const q = (s: string) => `"${s.replace(/["\\]/g, '\\$&')}"`;
		// ponytail: 200 recent issues sample a project; more is more requests per hour
		const sample = Object.keys(fields).length
			? await search(me.get()!.kind, `project = ${q(issue.project.key)} AND issuetype = ${q(issue.type)} AND updated >= -60d ORDER BY updated DESC`, [...Object.keys(fields), 'status'], 200)
			: [];
		fieldMeta.set({ ...fieldMeta.get(), [id]: { at: Date.now(), ...stats(sample, fields) } });
		db.set('fields', fieldMeta.get());
	} catch {
		// no meta: the issue shows its own properties only, and tries again on the next opening
	} finally {
		learning.delete(id);
	}
}

/** A write Jira couldn't be reached for: sent again, in order, when it can be. */
export type Pending = { key: string; method: string; path: string; body: unknown; label: string };
export const queue = atom<Pending[]>([]);
/** Something to tell the user that no caller is left to tell: a queued write Jira refused later. The page shows it. */
export const notice = atom('');

// no answer from Jira (offline, the proxy can't reach it), as against Jira saying no
const unreachable = (e: unknown) => !(e instanceof JiraError) || e.status === 502;

/**
 * One write. Jira's refusal throws (the caller puts its optimistic change back); no answer queues it and keeps the
 * change, to send when Jira answers again. True when Jira has it now.
 */
async function send(key: string, method: string, path: string, body: unknown, label: string): Promise<boolean> {
	// behind the writes already waiting, so they reach Jira in the order they were made
	if (!queue.get().length) {
		try {
			await api(method, path, body);
			return true;
		} catch (e) {
			if (!unreachable(e)) throw e;
		}
	}
	queue.set([...queue.get(), { key, method, path, body, label }]);
	db.set('queue', queue.get());
	flush();
	return false;
}

let flushing: Promise<void> | undefined;

/**
 * Sends the queued writes in order, one run at a time; stops at the first Jira still doesn't answer. A queued write
 * Jira refuses is dropped with a notice. Each issue written is then fetched again: Jira's word replaces the optimistic
 * change, so a refused one goes away.
 */
export const flush = (): Promise<void> => (flushing ??= drain().finally(() => (flushing = undefined)));

async function drain() {
	const touched = new Set<string>();
	while (queue.get().length && me.get()) {
		const [w] = queue.get();
		try {
			await api(w.method, w.path, w.body);
		} catch (e) {
			if (unreachable(e)) break;
			notice.set(`${w.label} (${w.key}) was refused: ${(e as Error).message}`);
		}
		touched.add(w.key);
		queue.set(queue.get().slice(1));
		db.set('queue', queue.get());
	}
	for (const key of touched) open(key, true);
}

/** Shows `local` on the issue at once and PUTs `body`; Jira's refusal puts the issue back and throws. */
async function edit(key: string, local: Partial<Issue>, body: unknown, label: string, rich = false) {
	const before = issues.get()[key];
	put({ ...before, ...local });
	try {
		await send(key, 'PUT', path(key, rich), body, label);
	} catch (e) {
		put(before);
		throw e;
	}
}

/** Moves the issue to the transition's status at once, then tells Jira; Jira's refusal puts it back and throws. */
export async function transition(key: string, t: Transition) {
	const before = issues.get()[key];
	put({ ...before, status: t.to, transitions: undefined });
	try {
		if (!(await send(key, 'POST', `${path(key)}/transitions`, { transition: { id: t.id } }, `Moving to ${t.to.name}`))) return;
	} catch (e) {
		put(before);
		throw e;
	}
	await open(key, true);
}

/** The issue's transitions, fetched when it was never opened. */
export async function transitionsOf(key: string): Promise<Transition[]> {
	if (!issues.get()[key]?.transitions) await open(key);
	return issues.get()[key]?.transitions ?? [];
}

/** A board's drop into a column of `statuses`: the transition into one of them, when the workflow has one. */
export async function moveTo(key: string, statuses: string[]) {
	const i = issues.get()[key];
	if (!i || statuses.includes(i.status.id)) return;
	const t = (await transitionsOf(key)).find((t) => statuses.includes(t.to.id));
	if (!t) throw new Error(`${key} can’t go from ${i.status.name} to that column`);
	await transition(key, t);
}

export async function rename(key: string, summary: string) {
	if (!summary.trim() || summary === issues.get()[key].summary) return;
	await edit(key, { summary }, { fields: { summary } }, 'Renaming');
}

/** Shows the new description at once; Jira's refusal puts the old one back and throws. */
export const describe = (key: string, description: Rich) => edit(key, { description }, { fields: { description } }, 'Editing the description', true);

export const assign = (key: string, u: User | null) => edit(key, { assignee: u }, { fields: { assignee: change.user(u, me.get()?.kind === 'cloud').body } }, 'Assigning');

export const prioritize = (key: string, p: Opt) => edit(key, { priority: p.name, priorityIcon: p.icon }, { fields: { priority: { id: p.id } } }, 'Changing the priority');

export const setLabels = (key: string, labels: string[]) => edit(key, { labels }, { fields: { labels } }, 'Changing the labels');

/** Sets one of the issue's other fields (`id`, shown as `name`) to a change made by fields.ts; empty takes it off. */
export function setField(key: string, id: string, name: string, c: Change) {
	const { [id]: _, ...rest } = issues.get()[key].props ?? {};
	return edit(key, { props: c.items.length ? { ...rest, [id]: { name, items: c.items } } : rest }, { fields: { [id]: c.body } }, `Changing ${name}`);
}

/** A field as Jira's edit or create screen has it: its name, schema and, for a field of choices, the choices. */
export type Editable = { name: string; schema: { type?: string; items?: string }; options?: Opt[]; required?: boolean };

const editableOf = (x: any): Editable => ({
	name: x.name,
	schema: { type: x.schema?.type, items: x.schema?.items },
	options: x.allowedValues?.filter((v: any) => v.id).map((v: any) => ({ id: String(v.id), name: v.value ?? v.name, icon: v.iconUrl })),
	required: !!x.required && !x.hasDefaultValue
});

const editables = new Map<string, Promise<Record<string, Editable>>>();

/**
 * The fields the issue's edit screen lets change, by id, with their choices. They go by project and issue type: asked
 * once for each in a session.
 */
export function editable(issue: Issue): Promise<Record<string, Editable>> {
	const id = metaKey(issue);
	let p = editables.get(id);
	if (!p) {
		p = api('GET', `${path(issue.key)}/editmeta`).then((em) => Object.fromEntries(Object.entries<any>(em.fields ?? {}).map(([f, x]) => [f, editableOf(x)])));
		p.catch(() => editables.delete(id));
		editables.set(id, p);
	}
	return p;
}

/** Shows the comment at once, marked pending, until Jira has it (queued: until it is sent). */
export async function comment(key: string, body: Rich) {
	const pending: Comment = { id: `pending-${Date.now()}`, author: me.get()!.user, body, created: new Date().toISOString(), pending: true };
	const i = issues.get()[key];
	put({ ...i, comments: [...(i.comments ?? []), pending] });
	try {
		if (!(await send(key, 'POST', `${path(key, true)}/comment`, { body }, 'Commenting'))) return;
	} catch (e) {
		const now = issues.get()[key];
		put({ ...now, comments: now.comments?.filter((c) => c.id !== pending.id) });
		throw e;
	}
	await open(key, true);
}

/**
 * Attaches files to the issue (a paste, a drop) and answers them, each with its media id on Cloud: what an ADF media
 * node names it by. Jira has the id only in where the file's content redirects to. Not queued offline.
 */
export async function attach(key: string, files: File[]): Promise<Array<{ file: Attachment; mediaId?: string }>> {
	const form = new FormData();
	for (const f of files) form.append('file', f, f.name);
	const added: Attachment[] = (await api<any[]>('POST', `${path(key)}/attachments`, form)).map(attachment);
	const cloud = me.get()?.kind === 'cloud';
	const out = await Promise.all(
		added.map(async (file) => {
			// one byte of it: only the redirect matters
			const res = cloud ? await fetch(`/api/jira/api/3/attachment/content/${file.id}`, { headers: { Range: 'bytes=0-0' } }).catch(() => null) : null;
			return { file, mediaId: res?.headers.get('X-Jira-Location')?.match(/\/file\/([0-9a-f-]{36})\//)?.[1] };
		})
	);
	const i = issues.get()[key];
	if (i) put({ ...i, attachments: [...(i.attachments ?? []), ...added] });
	return out;
}

const metaList = (r: any, cloud: string): any[] => r[cloud] ?? r.values ?? [];

/** The issue types a project's create screen offers (sub-tasks need a parent: left out). */
export async function issueTypes(project: string): Promise<Opt[]> {
	const r = await api('GET', `api/2/issue/createmeta/${encodeURIComponent(project)}/issuetypes?maxResults=100`);
	return metaList(r, 'issueTypes')
		.filter((t) => !t.subtask)
		.map((t) => ({ id: String(t.id), name: t.name, icon: t.iconUrl }));
}

/** The fields a project's create screen has for an issue type, by id. */
export async function createFields(project: string, type: string): Promise<Record<string, Editable>> {
	const r = await api('GET', `api/2/issue/createmeta/${encodeURIComponent(project)}/issuetypes/${encodeURIComponent(type)}?maxResults=200`);
	return Object.fromEntries(metaList(r, 'fields').map((f) => [f.fieldId ?? f.key, editableOf(f)]));
}

/**
 * Creates an issue from its fields as Jira takes them and answers its key. Not queued offline: the issue has no key to
 * show until Jira gives it one.
 */
export async function create(fields: Record<string, unknown>): Promise<string> {
	const r = await api('POST', `api/${me.get()?.kind === 'cloud' ? 3 : 2}/issue`, { fields });
	await open(r.key);
	return r.key;
}

export function saveViews(v: View[]) {
	custom.set(v);
	db.set('views', v);
}

function reset() {
	issues.set({});
	lists.set({});
	custom.set([]);
	filters.set([]);
	boards.set([]);
	fieldMeta.set({});
	seen.set({});
	queue.set([]);
	editables.clear();
	discovered = 0;
}

/** Another site's cache is dropped: one Jira's issues never show in another's views. */
export async function signIn(m: Me) {
	if ((await db.get<Me>('me'))?.site !== m.site) {
		await db.clear();
		await db.set('schema', SCHEMA);
		reset();
	}
	me.set(m);
	await db.set('me', m);
}

export async function signOut() {
	await fetch('/api/logout', { method: 'POST' });
	await db.clear();
	me.set(null);
	reset();
}

/**
 * People for an `@` mention: the ones the cached issues know first (at once), then Jira's user search. Cloud only:
 * mentions are an ADF node.
 */
export async function findPeople(query: string): Promise<User[]> {
	const q = query.toLowerCase();
	const found = new Map<string, User>();
	for (const i of Object.values(issues.get())) for (const u of [i.assignee, i.reporter]) if (u?.name.toLowerCase().includes(q)) found.set(u.id, u);
	if (q.length >= 2) {
		try {
			// people who left have no active account but still turn up
			const r: any[] = await api('GET', `api/3/user/search?query=${encodeURIComponent(query)}&maxResults=10`);
			for (const u of r) if (u.accountType === 'atlassian' && u.active !== false) found.set(u.accountId, user(u)!);
		} catch {
			// offline: the cached people are enough
		}
	}
	return [...found.values()].slice(0, 8);
}

/** The user has the issue in front of them: read as of its `updated`, and the most recently opened. */
export function look(issue: Issue) {
	const { [issue.key]: was, ...rest } = seen.get();
	if (was === issue.updated && Object.keys(seen.get()).at(-1) === issue.key) return;
	// ponytail: the last 300 issues looked at; older ones just read as never opened
	const kept = Object.entries(rest).slice(-299);
	seen.set({ ...Object.fromEntries(kept), [issue.key]: issue.updated });
	db.set('seen', seen.get());
}

/** Updated since the user last looked; never opened is not unread (it would make every issue so). */
export const unread = (s: Record<string, string>, i: Issue) => !!s[i.key] && s[i.key] < i.updated;
