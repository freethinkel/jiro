// Changes to issues: shown at once, sent to Jira (or queued), put back when Jira refuses; and creating issues.
import { api, attachment, dur, rest, type Attachment, type Comment, type Issue, type Link, type LinkType, type Ref, type Rich, type Transition, type User } from '#lib/shared/jira/api.ts';
import { change, type Change, type Opt } from '#lib/shared/jira/fields.ts';
import { me } from '#lib/modules/session/model/session.model.ts';
import { editable, editableOf, issues, open, path, put, type Editable } from './issue.model.ts';
import type { Group, Grouping } from './grouping.ts';
import { send } from './queue.model.ts';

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

export async function rename(key: string, summary: string) {
	if (!summary.trim() || summary === issues.get()[key].summary) return;
	await edit(key, { summary }, { fields: { summary } }, 'Renaming');
}

/** Shows the new description at once; Jira's refusal puts the old one back and throws. */
export const describe = (key: string, description: Rich) => edit(key, { description }, { fields: { description } }, 'Editing the description', true);

export const assign = (key: string, u: User | null) => edit(key, { assignee: u }, { fields: { assignee: change.user(u, me.get()?.kind === 'cloud').body } }, 'Assigning');

export const prioritize = (key: string, p: Opt) => edit(key, { priority: p.name, priorityIcon: p.icon }, { fields: { priority: { id: p.id } } }, 'Changing the priority');

/** Another type: Jira takes it when the type's workflow and fields are the same, else it wants a move, in Jira. */
export const retype = (key: string, t: Opt) => edit(key, { type: t.name, typeIcon: t.icon }, { fields: { issuetype: { id: t.id } } }, 'Changing the type');

export const setLabels = (key: string, labels: string[]) => edit(key, { labels }, { fields: { labels } }, 'Changing the labels');

/** Sets one of the issue's other fields (`id`, shown as `name`) to a change made by fields.ts; empty takes it off. */
export function setField(key: string, id: string, name: string, c: Change) {
	const { [id]: _, ...rest } = issues.get()[key].props ?? {};
	return edit(key, { props: c.items.length ? { ...rest, [id]: { name, items: c.items } } : rest }, { fields: { [id]: c.body } }, `Changing ${name}`);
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
export function estimate(key: string, seconds: number) {
	const t = issues.get()[key].time ?? { spent: 0, estimate: 0, remaining: 0 };
	const remaining = t.spent ? t.remaining : seconds;
	return edit(key, { time: { ...t, estimate: seconds, remaining } }, { fields: { timetracking: { originalEstimate: dur(seconds) } } }, 'Changing the estimate');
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
	try {
		if (!(await send(key, 'POST', 'api/2/issueLink', body, `Linking ${other.key}`))) return;
	} catch (e) {
		const now = issues.get()[key];
		put({ ...now, links: now.links?.filter((l) => l.id !== pending.id) });
		throw e;
	}
	await open(key, true);
}

/** Takes the link away at once; Jira's refusal puts it back and throws. */
export async function unlink(key: string, id: string) {
	const before = issues.get()[key];
	put({ ...before, links: before.links?.filter((l) => l.id !== id) });
	try {
		await send(key, 'DELETE', `api/2/issueLink/${encodeURIComponent(id)}`, undefined, 'Removing a link');
	} catch (e) {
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
	try {
		// Jira takes the person as a JSON string
		await send(key, on ? 'POST' : 'DELETE', `${path(key)}/watchers${on ? '' : `?${who}`}`, on ? m.user.id : undefined, on ? 'Watching' : 'Unwatching');
	} catch (e) {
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
	await Promise.all(Array.from({ length: 4 }, worker));
	return failed.length ? `${failed.length} of ${keys.length} failed: ${failed[0]}` : '';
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
