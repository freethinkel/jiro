// Changes to issues: shown at once, sent to Jira (or queued), put back when Jira refuses; and creating issues.
import { api, attachment, dur, rest, type Attachment, type Comment, type Issue, type Link, type LinkType, type Ref, type Rich, type Transition, type User } from '#lib/shared/jira/api.ts';
import { change, editor, rebuild, type Change, type Opt } from '#lib/shared/jira/fields.ts';
import { me } from '#lib/modules/session/model/session.model.ts';
import { editable, editableOf, issues, open, path, put, type Editable } from './issue.model.ts';
import type { Group, Grouping } from './grouping.ts';
import { send } from './queue.model.ts';

/** How to take a change back: what it was, and the change that undoes it. */
type Undo = { label: string; run: () => Promise<unknown> };
// the last changes, newest last; ponytail: this tab's, in memory, 30 deep: a reload forgets them
const undos: Undo[] = [];
// a change to several issues collects theirs here, to be taken back as one
let batch: Undo[] | null = null;
// an undo running: the changes it makes aren't themselves remembered
let undoing = false;

/** Remembers how to take back the change about to go out; answers how to forget it, when Jira refuses the change. */
function remember(key: string, label: string, run: () => Promise<unknown>): () => void {
	if (undoing) return () => {};
	const u = { label: `${label} (${key})`, run };
	(batch ?? undos).push(u);
	if (undos.length > 30) undos.shift();
	return () => {
		for (const list of [undos, batch ?? []]) if (list.includes(u)) list.splice(list.indexOf(u), 1);
	};
}

/** Takes the last change back (⌘Z); answers what it was, or null when nothing is left to undo. */
export async function undo(): Promise<string | null> {
	const u = undos.pop();
	if (!u) return null;
	undoing = true;
	try {
		await u.run();
	} finally {
		undoing = false;
	}
	return u.label;
}

/**
 * Shows `local` on the issue at once and PUTs `body`; Jira's refusal puts the issue back and throws. `back`: the change
 * that undoes it.
 */
async function edit(key: string, local: Partial<Issue>, body: unknown, label: string, rich = false, back?: () => Promise<unknown>) {
	const before = issues.get()[key];
	put({ ...before, ...local });
	const forget = back ? remember(key, label, back) : () => {};
	try {
		await send(key, 'PUT', path(key, rich), body, label);
	} catch (e) {
		forget();
		put(before);
		throw e;
	}
}

/** The choice of the issue's edit screen called `name` (a priority, a type), to set it back. */
async function choice(key: string, field: string, name: string | null) {
	const opt = (await editable(issues.get()[key]))[field]?.options?.find((o) => o.name === name);
	if (!opt) throw new Error(`${key} can’t be ${name ?? 'empty'} again here`);
	return opt;
}

/** Moves the issue to the transition's status at once, then tells Jira; Jira's refusal puts it back and throws. */
export async function transition(key: string, t: Transition) {
	const before = issues.get()[key];
	put({ ...before, status: t.to, transitions: undefined });
	const forget = remember(key, `Moving to ${t.to.name}`, async () => {
		const back = (await transitionsOf(key)).find((x) => x.to.id === before.status.id);
		if (!back) throw new Error(`${key} has no way back to ${before.status.name}`);
		await transition(key, back);
	});
	try {
		if (!(await send(key, 'POST', `${path(key)}/transitions`, { transition: { id: t.id } }, `Moving to ${t.to.name}`))) return;
	} catch (e) {
		forget();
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

/**
 * A list's drag to another group: the issue takes the group's value of what the list is grouped by. A status category
 * goes by the first transition into it; a priority or type, by the choices of the issue's edit screen.
 */
export async function moveToGroup(key: string, by: Grouping, g: Group) {
	const i = issues.get()[key];
	if (!i || g.issues.some((x) => x.key === key)) return;
	if (by === 'status') return moveTo(key, [g.id]);
	if (by === 'cat') {
		const t = (await transitionsOf(key)).find((t) => t.to.cat === g.cat);
		if (!t) throw new Error(`${key} can’t go from ${i.status.name} to ${g.label}`);
		return transition(key, t);
	}
	if (by === 'assignee') return assign(key, g.id === '-' ? null : g.issues[0].assignee);
	if (by === 'priority' || by === 'type') {
		const field = by === 'priority' ? 'priority' : 'issuetype';
		const opt = (await editable(i))[field]?.options?.find((o) => o.name === g.id);
		if (!opt) throw new Error(`${key} can’t be made ${g.label} here`);
		return by === 'priority' ? prioritize(key, opt) : retype(key, opt);
	}
}

const was = (key: string) => issues.get()[key];

export async function rename(key: string, summary: string): Promise<void> {
	const old = was(key).summary;
	if (!summary.trim() || summary === old) return;
	await edit(key, { summary }, { fields: { summary } }, 'Renaming', false, () => rename(key, old));
}

/** Shows the new description at once; Jira's refusal puts the old one back and throws. */
export function describe(key: string, description: Rich): Promise<void> {
	const old = was(key).description ?? null;
	return edit(key, { description }, { fields: { description } }, 'Editing the description', true, () => describe(key, old));
}

export function assign(key: string, u: User | null): Promise<void> {
	const old = was(key).assignee;
	return edit(key, { assignee: u }, { fields: { assignee: change.user(u, me.get()?.kind === 'cloud').body } }, 'Assigning', false, () => assign(key, old));
}

export function prioritize(key: string, p: Opt): Promise<void> {
	const old = was(key).priority;
	return edit(key, { priority: p.name, priorityIcon: p.icon }, { fields: { priority: { id: p.id } } }, 'Changing the priority', false, async () => prioritize(key, await choice(key, 'priority', old)));
}

/** Another type: Jira takes it when the type's workflow and fields are the same, else it wants a move, in Jira. */
export function retype(key: string, t: Opt): Promise<void> {
	const old = was(key).type;
	return edit(key, { type: t.name, typeIcon: t.icon }, { fields: { issuetype: { id: t.id } } }, 'Changing the type', false, async () => retype(key, await choice(key, 'issuetype', old)));
}

export function setLabels(key: string, labels: string[]): Promise<void> {
	const old = was(key).labels;
	return edit(key, { labels }, { fields: { labels } }, 'Changing the labels', false, () => setLabels(key, old));
}

/**
 * Sets one of the issue's other fields (`id`, shown as `name`) to a change made by fields.ts; empty takes it off. Its
 * undo is rebuilt from what showed before; a team or sprint has none (fields.ts's `rebuild`).
 */
export function setField(key: string, id: string, name: string, c: Change): Promise<void> {
	const i = was(key);
	const old = i.props?.[id]?.items ?? [];
	const { [id]: _, ...rest } = i.props ?? {};
	const back = async () => {
		const f = (await editable(issues.get()[key]))[id];
		const kind = f && editor(f.schema);
		const undone = kind && rebuild(kind, old, f.options, me.get()?.kind === 'cloud');
		if (!undone) throw new Error(`${name} can’t be put back here: set it again`);
		await setField(key, id, name, undone);
	};
	return edit(key, { props: c.items.length ? { ...rest, [id]: { name, items: c.items } } : rest }, { fields: { [id]: c.body } }, `Changing ${name}`, false, back);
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

/** Puts `comments` on the issue at once, then sends the write; Jira's refusal puts the old ones back and throws. */
async function rewrite(key: string, comments: (all: Comment[]) => Comment[], method: string, id: string, body: unknown, label: string) {
	const before = issues.get()[key];
	put({ ...before, comments: comments(before.comments ?? []) });
	try {
		if (!(await send(key, method, `${path(key, true)}/comment/${id}`, body, label))) return;
	} catch (e) {
		put({ ...issues.get()[key], comments: before.comments });
		throw e;
	}
	await open(key, true);
}

/** Shows the comment's new text at once; Jira's refusal puts the old one back and throws. */
export const editComment = (key: string, id: string, body: Rich) =>
	rewrite(key, (all) => all.map((c) => (c.id === id ? { ...c, body } : c)), 'PUT', id, { body }, 'Editing a comment');

/** Takes the comment away at once; Jira's refusal puts it back and throws. */
export const deleteComment = (key: string, id: string) => rewrite(key, (all) => all.filter((c) => c.id !== id), 'DELETE', id, undefined, 'Deleting a comment');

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
			const res = cloud ? await fetch(rest(`api/3/attachment/content/${file.id}`), { headers: { Range: 'bytes=0-0' } }).catch(() => null) : null;
			return { file, mediaId: res?.headers.get('X-Jira-Location')?.match(/\/file\/([0-9a-f-]{36})\//)?.[1] };
		})
	);
	const i = issues.get()[key];
	if (i) put({ ...i, attachments: [...(i.attachments ?? []), ...added] });
	return out;
}

/** Takes the file off the issue at once; Jira's refusal (only its author or an admin may) puts it back and throws. */
export async function detach(key: string, id: string) {
	const before = issues.get()[key];
	put({ ...before, attachments: before.attachments?.filter((a) => a.id !== id) });
	try {
		await send(key, 'DELETE', `api/2/attachment/${encodeURIComponent(id)}`, undefined, 'Deleting a file');
	} catch (e) {
		put({ ...issues.get()[key], attachments: before.attachments });
		throw e;
	}
}

/** Logs `seconds` of work on the issue: shown at once (logged up, left down), then sent; Jira's refusal takes it back. */
export async function logWork(key: string, seconds: number) {
	const before = issues.get()[key];
	const t = before.time ?? { spent: 0, estimate: 0, remaining: 0 };
	put({ ...before, time: { ...t, spent: t.spent + seconds, remaining: Math.max(0, t.remaining - seconds) } });
	try {
		if (!(await send(key, 'POST', `${path(key)}/worklog`, { timeSpentSeconds: seconds }, `Logging ${dur(seconds)}`))) return;
	} catch (e) {
		put({ ...issues.get()[key], time: before.time });
		throw e;
	}
	await open(key, true);
}

/** Sets the original estimate; Jira puts what is left to it too while nothing is logged. */
export function estimate(key: string, seconds: number): Promise<void> {
	const t = issues.get()[key].time ?? { spent: 0, estimate: 0, remaining: 0 };
	const remaining = t.spent ? t.remaining : seconds;
	return edit(key, { time: { ...t, estimate: seconds, remaining } }, { fields: { timetracking: { originalEstimate: dur(seconds) } } }, 'Changing the estimate', false, () => estimate(key, t.estimate));
}

let linkTypesOnce: Promise<LinkType[]> | undefined;
/** The site's kinds of link, asked once a page load. */
export function linkTypes(): Promise<LinkType[]> {
	linkTypesOnce ??= api('GET', 'api/2/issueLinkType').then((r) => r.issueLinkTypes.map((t: any) => ({ id: String(t.id), name: t.name, outward: t.outward, inward: t.inward })));
	linkTypesOnce.catch(() => (linkTypesOnce = undefined));
	return linkTypesOnce;
}

/**
 * Links the issue to `other` by `type`, from its `outward` side ("blocks") or its inward one ("is blocked by"): shown
 * at once, then the issue is fetched again for the link's id.
 */
export async function link(key: string, type: LinkType, outward: boolean, other: Ref) {
	const before = issues.get()[key];
	const pending: Link = { id: `pending-${Date.now()}`, label: outward ? type.outward : type.inward, issue: other };
	put({ ...before, links: [...(before.links ?? []), pending] });
	// Jira's issue link reads "inwardIssue <outward> outwardIssue": the one that blocks is the inward issue
	const [from, to] = outward ? [key, other.key] : [other.key, key];
	const body = { type: { id: type.id }, inwardIssue: { key: from }, outwardIssue: { key: to } };
	// Jira's id comes with the issue fetched again
	const forget = remember(key, `Linking ${other.key}`, async () => {
		const l = issues.get()[key].links?.find((l) => l.issue.key === other.key && l.label === pending.label && !l.id.startsWith('pending-'));
		if (l) await unlink(key, l.id);
	});
	try {
		if (!(await send(key, 'POST', 'api/2/issueLink', body, `Linking ${other.key}`))) return;
	} catch (e) {
		forget();
		const now = issues.get()[key];
		put({ ...now, links: now.links?.filter((l) => l.id !== pending.id) });
		throw e;
	}
	await open(key, true);
}

/** Takes the link away at once; Jira's refusal puts it back and throws. */
export async function unlink(key: string, id: string) {
	const before = issues.get()[key];
	const gone = before.links?.find((l) => l.id === id);
	put({ ...before, links: before.links?.filter((l) => l.id !== id) });
	// linked again by the kind whose side reads as it did
	const forget = gone
		? remember(key, `Removing the link to ${gone.issue.key}`, async () => {
				const types = await linkTypes();
				const out = types.find((t) => t.outward === gone.label);
				const type = out ?? types.find((t) => t.inward === gone.label);
				if (type) await link(key, type, !!out, gone.issue);
			})
		: () => {};
	try {
		await send(key, 'DELETE', `api/2/issueLink/${encodeURIComponent(id)}`, undefined, 'Removing a link');
	} catch (e) {
		forget();
		put({ ...issues.get()[key], links: before.links });
		throw e;
	}
}

/** Starts or stops watching the issue as me: shown at once; Jira's refusal puts it back and throws. */
export async function watch(key: string, on: boolean) {
	const before = issues.get()[key];
	const m = me.get()!;
	put({ ...before, watching: on, watchers: Math.max(0, (before.watchers ?? 0) + (on ? 1 : -1)) });
	const who = m.kind === 'cloud' ? `accountId=${encodeURIComponent(m.user.id)}` : `username=${encodeURIComponent(m.user.id)}`;
	const forget = remember(key, on ? 'Watching' : 'Unwatching', () => watch(key, !on));
	try {
		// Jira takes the person as a JSON string
		await send(key, on ? 'POST' : 'DELETE', `${path(key)}/watchers${on ? '' : `?${who}`}`, on ? m.user.id : undefined, on ? 'Watching' : 'Unwatching');
	} catch (e) {
		forget();
		put({ ...issues.get()[key], watching: before.watching, watchers: before.watchers });
		throw e;
	}
}

/** Moves the issue to the status called `name`, by the transition its workflow has into it. */
export async function moveToStatus(key: string, name: string) {
	const t = (await transitionsOf(key)).find((t) => t.to.name === name);
	if (!t) throw new Error(`${key} can’t go to ${name}`);
	await transition(key, t);
}

/**
 * Does `fn` to each issue, a few at a time (not a hundred requests at once); answers what Jira refused, as one message,
 * or '' when all went through.
 */
export async function each(keys: string[], fn: (key: string) => Promise<unknown>): Promise<string> {
	const failed: string[] = [];
	const rest = [...keys];
	const worker = async () => {
		for (let k = rest.shift(); k; k = rest.shift()) await fn(k).catch((e) => failed.push((e as Error).message));
	};
	// the changes to them all are one undo; a reading run (transitions) has none to collect
	const outer = batch;
	const mine: Undo[] = (batch = []);
	try {
		await Promise.all(Array.from({ length: 4 }, worker));
	} finally {
		batch = outer;
	}
	if (mine.length) (batch ?? undos).push({ label: `${mine.length} changes`, run: () => Promise.all(mine.map((u) => u.run())) });
	return failed.length ? `${failed.length} of ${keys.length} failed: ${failed[0]}` : '';
}

const metaList = (r: any, cloud: string): any[] => r[cloud] ?? r.values ?? [];

/**
 * The issue types a project's create screen offers. Sub-tasks need a parent: left out, or with `child` (an issue made
 * under another) first, the others after them (an epic's issues are of those).
 */
export async function issueTypes(project: string, child = false): Promise<Opt[]> {
	const r = await api('GET', `api/2/issue/createmeta/${encodeURIComponent(project)}/issuetypes?maxResults=100`);
	return metaList(r, 'issueTypes')
		.filter((t) => child || !t.subtask)
		.sort((a, b) => Number(!!b.subtask) - Number(!!a.subtask))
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
