// Insights: a view's issues counted, from the cache, for the charts of its Insights mode.
import { type Cat, type Issue, type User } from '#lib/shared/jira/api.ts';

/** One bar of a breakdown: its issues by status category. */
export type Split = { id: string; label: string; user?: User | null; counts: Record<Cat, number>; total: number };
export type Week = { start: Date; created: number; resolved: number };

const DAY = 86_400_000;
const MONDAY = Date.UTC(1970, 0, 5);

// business days from a Monday long ago to `t`, local time: five a week, a weekend's hours not counted
const worked = (t: number) => {
	const d = (t - new Date(t).getTimezoneOffset() * 60_000 - MONDAY) / DAY;
	const w = Math.floor(d / 7);
	return w * 5 + Math.min(d - w * 7, 5);
};

/**
 * Business days (Monday to Friday, in parts) from `a` to `b`, negative when `b` is earlier.
 * ponytail: whole days, not working hours, and holidays count; a site calendar if the numbers must match HR's
 */
export const bizDays = (a: string | number, b: string | number) => worked(new Date(b).getTime()) - worked(new Date(a).getTime());

// ponytail: "won't do" by the resolution's or the Done status's name, English only; a site's own names want a setting
const DROPPED = /not needed|won.?t|cancel|duplicate|reject|obsolete|declined|invalid|cannot reproduce/i;

/** Done without being done: cancelled, a duplicate, not needed. */
export const dropped = (i: Issue) => i.status.cat === 'done' && DROPPED.test(i.resolution || i.status.name);

/** The issues by assignee, type or priority, the most open first. */
export function breakdown(issues: Issue[], by: 'assignee' | 'type' | 'priority' | 'team'): Split[] {
	const byId = new Map<string, Split>();
	for (const i of issues) {
		const [id, label] =
			by === 'assignee' ? [i.assignee?.id ?? '-', i.assignee?.name ?? 'Unassigned'] : by === 'type' ? [i.type, i.type || 'No type'] : by === 'team' ? [i.team || '-', i.team || 'No team'] : [i.priority ?? '-', i.priority ?? 'No priority'];
		let s = byId.get(id);
		if (!s) byId.set(id, (s = { id, label, user: by === 'assignee' ? i.assignee : undefined, counts: { new: 0, indeterminate: 0, done: 0 }, total: 0 }));
		s.counts[i.status.cat]++;
		s.total++;
	}
	const open = (s: Split) => s.total - s.counts.done;
	return [...byId.values()].sort((a, b) => open(b) - open(a) || b.total - a.total);
}

/** Monday 00:00, local time, of the week `t` falls in. */
export function weekOf(t: number) {
	const d = new Date(t);
	d.setHours(0, 0, 0, 0);
	d.setDate(d.getDate() - ((d.getDay() + 6) % 7));
	return d;
}

/** Issues created and resolved in each of the last `weeks` weeks, this one last. */
export function weekly(issues: Issue[], weeks = 12, now = Date.now()): Week[] {
	const first = weekOf(now);
	first.setDate(first.getDate() - 7 * (weeks - 1));
	const out: Week[] = Array.from({ length: weeks }, (_, n) => ({ start: new Date(first.getFullYear(), first.getMonth(), first.getDate() + 7 * n), created: 0, resolved: 0 }));
	// by the week's start, not by 7-day steps: a DST change makes a week an hour short
	const at = (iso: string) => out.findLastIndex((w) => w.start.getTime() <= new Date(iso).getTime());
	for (const i of issues) {
		const c = at(i.created);
		if (c >= 0) out[c].created++;
		const r = i.resolved && !dropped(i) ? at(i.resolved) : -1;
		if (r >= 0) out[r].resolved++;
	}
	return out;
}

/** Today as a due date is written: `2026-12-10`, local time. */
export const today = (now = Date.now()) => new Date(now - new Date(now).getTimezoneOffset() * 60_000).toISOString().slice(0, 10);

/** Open (not Done) issues due today or before, the longest overdue first. */
export const overdue = (issues: Issue[], now = Date.now()) =>
	issues.filter((i) => i.due && i.status.cat !== 'done' && i.due <= today(now)).sort((a, b) => a.due!.localeCompare(b.due!));

/** Open issues no one has touched for `days`, the oldest first. */
export const stale = (issues: Issue[], days = 14, now = Date.now()) =>
	issues.filter((i) => i.status.cat !== 'done' && now - new Date(i.updated).getTime() > days * DAY).sort((a, b) => a.updated.localeCompare(b.updated));

/** How many issues are in each status category, Done without the dropped ones; and those. */
export function byCat(issues: Issue[]) {
	const n = { new: 0, indeterminate: 0, done: 0, dropped: 0 } as Record<Cat | 'dropped', number>;
	for (const i of issues) n[dropped(i) ? 'dropped' : i.status.cat]++;
	return n;
}

/** Open issues no one is assigned. */
export const unassigned = (issues: Issue[]) => issues.filter((i) => !i.assignee && i.status.cat !== 'done');

const median = (xs: number[]) => xs.sort((a, b) => a - b)[Math.floor((xs.length - 1) / 2)];
const p85 = (xs: number[]) => xs.sort((a, b) => a - b)[Math.ceil(xs.length * 0.85) - 1];

export type Lead = { label: string; median: number; p85: number; n: number };

/** Business days from created to resolved of the issues done (not dropped), by priority or type: the median and the 85th percentile. */
export function leadTimes(issues: Issue[], by: 'priority' | 'type'): Lead[] {
	const days = new Map<string, number[]>();
	for (const i of issues) {
		if (!i.resolved || dropped(i)) continue;
		const k = (by === 'priority' ? i.priority : i.type) || (by === 'priority' ? 'No priority' : 'No type');
		const d = bizDays(i.created, i.resolved);
		if (d >= 0) days.set(k, [...(days.get(k) ?? []), d]);
	}
	return [...days].map(([label, d]) => ({ label, median: median(d), p85: p85(d), n: d.length })).sort((a, b) => b.n - a.n);
}

/**
 * Money in a title, as some write it: "[$5K Uplift]", "$2,5K", "$1.2M", "$1,500". A comma before three digits groups
 * thousands, before fewer is a decimal point. A range ("$2-5K") counts its low end, in the unit after it.
 */
export function money(summary: string): number {
	const m = summary.match(/\$\s?(\d+(?:[.,]\d+)?)(?:\s?[-–]\s?\$?\d+(?:[.,]\d+)?)?\s?([kKmM])?/);
	if (!m) return 0;
	const n = Number(/,\d{3}$/.test(m[1]) ? m[1].replace(',', '') : m[1].replace(',', '.'));
	return n * (m[2]?.toLowerCase() === 'm' ? 1e6 : m[2] ? 1e3 : 1);
}

/** The money in the titles by status category, the dropped left out. */
export function atStake(issues: Issue[]) {
	const sum = { new: 0, indeterminate: 0, done: 0 } as Record<Cat, number>;
	for (const i of issues) if (!dropped(i)) sum[i.status.cat] += money(i.summary);
	return sum;
}

export type Late = { issue: Issue; by: number };
export type OnTime = { measured: number; onTime: number; late: Late[]; median: number; p85: number; coverage: number };

/**
 * Of the done issues (not dropped) with a due date, those resolved by the end of it; the late ones with how many
 * business days past it, the latest first. `coverage`: the share of done issues that had a due date.
 */
export function onTime(issues: Issue[]): OnTime {
	const done = issues.filter((i) => i.status.cat === 'done' && !dropped(i) && i.resolved);
	const dated = done.filter((i) => i.due);
	const late = dated
		// from the due day's end, the next midnight: done over the weekend after a Friday due date is no business day late
		.map((issue) => ({ issue, by: bizDays(new Date(`${issue.due}T00:00:00`).getTime() + DAY, issue.resolved!) }))
		.filter((l) => l.by > 0)
		.sort((a, b) => b.by - a.by);
	const by = late.map((l) => l.by);
	return { measured: dated.length, onTime: dated.length - late.length, late, median: by.length ? median(by) : 0, p85: by.length ? p85(by) : 0, coverage: done.length ? dated.length / done.length : 0 };
}

/** The issues with money in their title, the dropped left out: the most first. */
export const valued = (issues: Issue[]) =>
	issues.filter((i) => !dropped(i) && money(i.summary)).sort((a, b) => money(b.summary) - money(a.summary));

const quote = (s: string) => `"${s.replace(/["\\]/g, '\\$&')}"`;

/** The JQL of a breakdown's row: its assignee (account id), type or priority; '-' for none. */
export function clauseOf(by: 'assignee' | 'type' | 'priority', id: string) {
	const field = by === 'type' ? 'issuetype' : by;
	return id === '-' || !id ? `${field} is EMPTY` : `${field} = ${quote(id)}`;
}

/** Done issues resolved in the last `days`, and every open one: what Insights counts for that period. */
export const within = (issues: Issue[], days: number, now = Date.now()) =>
	issues.filter((i) => i.status.cat !== 'done' || new Date(i.resolved ?? i.updated).getTime() >= now - days * DAY);

/**
 * Insights in a few lines for a chat: what got done, what is late or stuck, the money under way. `b` makes a phrase bold,
 * `issue` writes an issue (a link in HTML, its key and title in plain text).
 */
export function digest(name: string, issues: Issue[], all: Issue[], days: number, f: { b: (s: string) => string; issue: (i: Issue) => string }, now = Date.now()): string[] {
	const n = byCat(issues);
	const t = onTime(issues);
	const late = overdue(issues, now);
	const idle = stale(issues, 14, now);
	const stuck = epics(issues, all).filter((e) => now - new Date(e.last).getTime() > 30 * DAY);
	const stake = atStake(issues);
	const top = (list: Issue[]) => list.slice(0, 3).map((i) => `    ◦ ${f.issue(i)}`);
	const usd = (x: number) => `$${x >= 1e6 ? `${+(x / 1e6).toFixed(1)}M` : x >= 1e3 ? `${+(x / 1e3).toFixed(1)}K` : x}`;
	return [
		`${f.b(name)}, the last ${days} days`,
		`• Done ${n.done}${n.dropped ? ` (+${n.dropped} dropped)` : ''} · in progress ${n.indeterminate} · to do ${n.new}`,
		...(t.measured ? [`• On time ${Math.round((t.onTime / t.measured) * 100)}% (${t.onTime} of ${t.measured} with a due date)`] : []),
		...(late.length ? [`• ${f.b(`Overdue ${late.length}`)}`, ...top(late)] : []),
		...(idle.length ? [`• Untouched 14+ days ${idle.length}`, ...top(idle)] : []),
		...(stuck.length ? [`• Epics still for 30+ days ${stuck.length}`, ...top(stuck.map((e) => e.issue))] : []),
		...(stake.new + stake.indeterminate + stake.done ? [`• Value: ${usd(stake.done)} shipped · ${usd(stake.indeterminate)} under way · ${usd(stake.new)} waiting`] : [])
	];
}

export type Epic = { issue: Issue; counts: Record<Cat, number>; total: number; last: string };

/**
 * The open epics among `issues` (by type, or the parent of cached issues that are no sub-tasks: a story with sub-tasks is
 * no epic), each with its children
 * in the cache by status category and when it or a child last changed: the longest still first.
 * ponytail: children by `parent`, Cloud's; Server/DC's Epic Link field is not read, so its epics show none
 */
export function epics(issues: Issue[], all: Issue[]): Epic[] {
	const kids = new Map<string, Issue[]>();
	const above = new Set<string>();
	for (const i of all) {
		if (!i.parent) continue;
		kids.set(i.parent.key, [...(kids.get(i.parent.key) ?? []), i]);
		if (!/sub-?task/i.test(i.type)) above.add(i.parent.key);
	}
	return issues
		.filter((i) => i.status.cat !== 'done' && (/epic/i.test(i.type) || above.has(i.key)))
		.map((issue) => {
			const k = kids.get(issue.key) ?? [];
			const counts = { new: 0, indeterminate: 0, done: 0 } as Record<Cat, number>;
			for (const c of k) counts[c.status.cat]++;
			const last = [issue, ...k].map((i) => i.updated).reduce((a, b) => (a > b ? a : b));
			return { issue, counts, total: k.length, last };
		})
		.sort((a, b) => a.last.localeCompare(b.last));
}
