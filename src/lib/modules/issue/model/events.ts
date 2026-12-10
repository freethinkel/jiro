// What others did on an issue, read from its comments and changelog as an opened issue keeps them: Inbox's lines.
import type { Adf } from '#lib/shared/jira/adf.ts';
import type { Issue, Rich, User } from '#lib/shared/jira/api.ts';

export type Event = {
	key: string;
	/** `c<comment id>` or `h<change id>`: unique within the issue. */
	id: string;
	at: string;
	who: User | null;
	/** `mention`: a comment that names me; `assigned`: given to me; `failed`, `passed`: an MR's pipeline ended so. */
	kind: 'mention' | 'comment' | 'assigned' | 'status' | 'change' | 'failed' | 'passed';
	text: string;
};

// changes that say nothing to a person
const NOISE = new Set(['Rank', 'rank']);

const walk = (n: Adf): string => (n.text ?? (n.type === 'mention' ? (n.attrs?.text ?? '') : '')) + ' ' + (n.content ?? []).map(walk).join(' ');
/** A comment as one line of plain text. */
const plain = (r: Rich) => (!r ? '' : typeof r === 'string' ? r : walk(r)).replace(/\s+/g, ' ').trim();

// a mention: ADF's mention node with the account id (Server's wiki markup has [~name], checked above)
const mentions = (n: Adf, id: string): boolean => (n.type === 'mention' && n.attrs?.id === id) || (n.content ?? []).some((c) => mentions(c, id));

// by the issue as it is: Inbox asks again on every change to any issue, and an unchanged one is the same object
const known = new WeakMap<Issue, { me: User; events: Event[] }>();

/** Others' comments and changes on the issue, oldest first. `me`: whose they are not, and whom a mention names. */
export function eventsOf(i: Issue, me: User): Event[] {
	const hit = known.get(i);
	if (hit?.me === me) return hit.events;
	const events = read(i, me);
	known.set(i, { me, events });
	return events;
}

function read(i: Issue, me: User): Event[] {
	const out: Event[] = [];
	for (const c of i.comments ?? []) {
		if (!c.author || c.author.id === me.id || c.pending) continue;
		const named = !!c.body && (typeof c.body === 'string' ? c.body.includes(`[~${me.id}]`) || c.body.includes(`[~accountid:${me.id}]`) : mentions(c.body, me.id));
		out.push({ key: i.key, id: `c${c.id}`, at: c.created, who: c.author, kind: named ? 'mention' : 'comment', text: plain(c.body).slice(0, 200) });
	}
	for (const h of i.history ?? []) {
		if (h.author?.id === me.id) continue;
		const items = h.items.filter((x) => !NOISE.has(x.field));
		if (!items.length) continue;
		const status = items.find((x) => x.field.toLowerCase() === 'status');
		const mine = items.find((x) => x.field.toLowerCase() === 'assignee' && x.to === me.name);
		out.push({
			key: i.key,
			id: `h${h.id}`,
			at: h.created,
			who: h.author,
			kind: mine ? 'assigned' : status ? 'status' : 'change',
			text: mine ? 'assigned it to you' : status ? `${status.from ?? '—'} → ${status.to ?? '—'}` : `changed ${[...new Set(items.map((x) => x.field))].join(', ')}`
		});
	}
	return out.sort((a, b) => a.at.localeCompare(b.at));
}
