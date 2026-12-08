// The issues Jiro knows, kept in SQLite (db.ts): fetching one in full, what its fields are, what the user has read.
// Components read the stores as `$issues`, `$seen`…; every change replaces the object.
import { atom } from 'nanostores';
import * as db from '#lib/shared/db/db.ts';
import { keepNames, nameMedia, type Adf } from '#lib/shared/jira/adf.ts';
import { api, DETAIL, FIELDS, normalize, OWN, rest, search, user, type Issue, type Rich, type User } from '#lib/shared/jira/api.ts';
import { pinsOf, stats, type Meta, type Opt } from '#lib/shared/jira/fields.ts';
import { fail, me } from '#lib/modules/session/model/session.model.ts';
import { flush } from './queue.model.ts';

export const issues = atom<Record<string, Issue>>({});
/** Per `project/type` (see metaKey): the fields its edit screen has and how its issues fill them. */
export const fieldMeta = atom<Record<string, Meta>>({});
/**
 * The `updated` of each issue when the user last looked at it, the last looked at last: an issue updated since is
 * unread, and the order is the palette's "recently opened".
 */
export const seen = atom<Record<string, string>>({});

/** Shows the issue as it is now and keeps it. */
export function put(issue: Issue) {
	issues.set({ ...issues.get(), [issue.key]: issue });
	db.putIssues([issue]);
}

// rich text (description, comments) goes through v3 on Cloud, where it is ADF; v2's wiki markup is all Server/DC has
export const path = (key: string, rich = false) => `api/${rich && me.get()?.kind === 'cloud' ? 3 : 2}/issue/${encodeURIComponent(key)}`;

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
		// and on Cloud, Jira's own rendering of the text, which names the files a comment shows (its ADF mostly doesn't)
		const cloud = me.get()!.kind === 'cloud';
		const slow = api('GET', `${path(key)}?fields=status${cloud ? ',description,comment' : ''}&expand=transitions,changelog${cloud ? ',renderedFields' : ''}`);
		slow.catch(() => {}); // awaited below; this only keeps an early failure from going unhandled
		const raw = await api('GET', `${path(key, true)}?fields=${DETAIL.join(',')}&expand=names,schema`);
		const cached = issues.get()[key];
		const issue = normalize(raw);
		// until the rest arrives: the last known changes, and transitions while the status is the same
		issue.history = cached?.history;
		if (cached?.status.id === issue.status.id) issue.transitions = cached.transitions;
		// the files the text and comments showed, by the names Jira's rendering gave them last time: without them they'd
		// show as missing till it comes again, and a video would load anew
		if (cached) {
			const before = [cached.description, ...(cached.comments ?? []).map((c) => c.body)];
			issue.description = keepNames(issue.description, before) as Rich;
			issue.comments = issue.comments?.map((c) => ({ ...c, body: keepNames(c.body, before) as Rich }));
		}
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
		const now = issues.get()[key];
		const files = now.attachments ?? [];
		const shown = new Map<string, string>((late.renderedFields?.comment?.comments ?? []).map((c: any) => [c.id, c.body]));
		put({
			...now,
			...(cloud && {
				description: nameMedia(now.description as Adf, late.renderedFields?.description, files),
				comments: now.comments?.map((c) => ({ ...c, body: nameMedia(c.body as Adf, shown.get(c.id), files) as Rich }))
			}),
			history: full.history,
			detailed: now.updated,
			transitions: full.transitions,
			...(subtasks && { subtasks })
		});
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
	// meta from before stages were counted, or Jira's pins read, is learned again at once
	if ((old?.stages && old.pinned && Date.now() - old.at < 3600_000) || learning.has(id) || !me.get()) return;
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
		// ponytail: Jira's pins are an undocumented preference (Cloud's new issue view); gone or changed, none, and Jiro's own pins still work
		const pinned = me.get()!.kind === 'cloud' ? await fetch(rest(`api/3/mypreferences?key=${encodeURIComponent(`jira.user.issue.details.pinned-fields.${issue.project.key}`)}`))
						.then((r) => (r.ok ? r.text() : ''))
						.then(pinsOf, () => []) : [];
		fieldMeta.set({ ...fieldMeta.get(), [id]: { at: Date.now(), ...stats(sample, fields), pinned } });
		db.set('fields', fieldMeta.get());
	} catch {
		// no meta: the issue shows its own properties only, and tries again on the next opening
	} finally {
		learning.delete(id);
	}
}

/** A field as Jira's edit or create screen has it: its name, schema and, for a field of choices, the choices. */
export type Editable = { name: string; schema: { type?: string; items?: string }; options?: Opt[]; required?: boolean };

export const editableOf = (x: any): Editable => ({
	name: x.name,
	schema: { type: x.schema?.type, items: x.schema?.items },
	options: x.allowedValues?.filter((v: any) => v.id).map((v: any) => ({ id: String(v.id), name: v.value ?? v.name, icon: v.iconUrl })),
	required: !!x.required && !x.hasDefaultValue
});

const editables = new Map<string, Promise<Record<string, Editable>>>();
/** The last answer for each project and type, kept: what is editable shows at once, and offline too. */
let editmeta: Record<string, Record<string, Editable>> = {};

/** The kept answers, as loaded from the cache (none: signed out). */
export function restoreEditable(kept: typeof editmeta = {}) {
	editables.clear();
	editmeta = kept;
}

/**
 * The fields the issue's edit screen lets change, by id, with their choices. They go by project and issue type: the
 * kept answer at once, asked again once for each in a session.
 */
export function editable(issue: Issue): Promise<Record<string, Editable>> {
	const id = metaKey(issue);
	if (!editables.has(id)) {
		const p = api('GET', `${path(issue.key)}/editmeta`).then((em) => {
			const fields = Object.fromEntries(Object.entries<any>(em.fields ?? {}).map(([f, x]) => [f, editableOf(x)]));
			editmeta = { ...editmeta, [id]: fields };
			db.set('editmeta', editmeta);
			return fields;
		});
		p.catch(() => editables.delete(id));
		editables.set(id, p);
	}
	return editmeta[id] ? Promise.resolve(editmeta[id]) : editables.get(id)!;
}

// a team's avatar by its id, as an issue of the team showed it; null: the team has no issue to show it
const teamIcons = new Map<string, string | null>();

/**
 * The Atlassian teams a Team field (`id`: customfield_N) can take, as Jira's JQL suggestions have them: the first ones,
 * or those matching `query`. The suggestions have no avatars: `early` gets the teams with the ones the cached issues
 * show, the answer has each team's from one of its issues.
 * ponytail: a search per team not seen yet, once a session; Atlassian's Teams API if teams without issues need theirs.
 */
export async function findTeams(id: string, query = '', early?: (teams: Opt[]) => void): Promise<Opt[]> {
	const field = `cf[${id.replace('customfield_', '')}]`;
	const r = await api('GET', `api/2/jql/autocompletedata/suggestions?fieldName=${encodeURIComponent(field)}&fieldValue=${encodeURIComponent(query)}`);
	const cached = new Map(Object.values(issues.get()).flatMap((i) => i.props?.[id]?.items ?? []).map((it) => [it.text, it.icon]));
	const teams: Opt[] = (r.results ?? []).map((t: { value: string; displayName: string }) => {
		// the match comes in <b>, as HTML
		const name = new DOMParser().parseFromString(t.displayName, 'text/html').body.textContent ?? t.displayName;
		return { id: t.value, name, icon: teamIcons.get(t.value) ?? cached.get(name) };
	});
	early?.(teams);
	await Promise.all(
		teams
			.filter((t) => !t.icon && !teamIcons.has(t.id))
			.map(async (t) => {
				const found = await api('POST', 'api/2/search/jql', { jql: `${field} = "${t.id}"`, fields: [id], maxResults: 1 }).catch(() => null);
				const icon = found?.issues?.[0]?.fields?.[id]?.avatarUrl;
				if (found) teamIcons.set(t.id, typeof icon === 'string' ? icon : null);
			})
	);
	return teams.map((t) => ({ ...t, icon: t.icon ?? teamIcons.get(t.id) ?? undefined }));
}

/**
 * People for an `@` mention: the ones the cached issues know first (at once), then Jira's user search. Cloud only:
 * mentions are an ADF node.
 */
export async function findPeople(query: string, early?: (cached: User[]) => void): Promise<User[]> {
	const q = query.toLowerCase();
	const found = new Map<string, User>();
	for (const i of Object.values(issues.get())) for (const u of [i.assignee, i.reporter]) if (u?.name.toLowerCase().includes(q)) found.set(u.id, u);
	// the cached ones at once (`early`), Jira's added when it answers
	early?.([...found.values()].slice(0, 8));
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
