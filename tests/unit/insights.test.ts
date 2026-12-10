// bun test: Insights' counts
import { expect, test } from 'bun:test';
import { breakdown, overdue, stale, weekly } from '#lib/modules/issue/model/insights.ts';
import type { Issue } from '#lib/shared/jira/api.ts';

const now = new Date(2026, 11, 10, 12).getTime(); // a Thursday
const issue = (key: string, cat: Issue['status']['cat'], o: Partial<Issue> = {}) =>
	({ key, type: 'Task', priority: null, assignee: null, status: { id: cat, name: cat, cat }, created: new Date(2026, 11, 8).toISOString(), updated: new Date(now).toISOString(), ...o }) as Issue;

test('breakdown: by assignee, the most open first, split by category', () => {
	const al = { id: 'al', name: 'Al' };
	const s = breakdown([issue('A-1', 'done', { assignee: al }), issue('A-2', 'new'), issue('A-3', 'new'), issue('A-4', 'indeterminate', { assignee: al })], 'assignee');
	expect(s.map((x) => x.label)).toEqual(['Unassigned', 'Al']);
	expect(s[1].counts).toEqual({ new: 0, indeterminate: 1, done: 1 });
});

test('weekly: created and resolved fall in their weeks, this one last', () => {
	const w = weekly([issue('A-1', 'done', { resolved: new Date(2026, 11, 1).toISOString() }), issue('A-2', 'new', { created: new Date(2026, 0, 1).toISOString() })], 3, now);
	expect(w.map((x) => x.start.getDate())).toEqual([23, 30, 7]);
	expect(w.map((x) => [x.created, x.resolved])).toEqual([[0, 0], [0, 1], [1, 0]]);
});

test('overdue: open issues due today or before; stale: open ones only', () => {
	const old = new Date(2026, 10, 1).toISOString();
	const list = [issue('A-1', 'new', { due: '2026-12-09', updated: old }), issue('A-2', 'done', { due: '2026-12-01', updated: old }), issue('A-3', 'new', { due: '2026-12-10' })];
	expect(overdue(list, now).map((i) => i.key)).toEqual(['A-1', 'A-3']);
	expect(stale(list, 14, now).map((i) => i.key)).toEqual(['A-1']);
});

test('money: K, M, a decimal comma, a thousands comma', async () => {
	const { money } = await import('#lib/modules/issue/model/insights.ts');
	expect([money('AMD [$5K Uplift]'), money('SSO [$2,5K]'), money('$1.2M deal'), money('fee $1,500'), money('deal-breaker, $2-5K MRR'), money('no money')]).toEqual([5000, 2500, 1_200_000, 1500, 2000, 0]);
});

test('dropped: Done as Not Needed counts neither as done nor as resolved; lead times leave it out', async () => {
	const { byCat, leadTimes } = await import('#lib/modules/issue/model/insights.ts');
	const at = (d: number) => new Date(2026, 11, d).toISOString();
	const list = [
		issue('A-1', 'done', { created: at(1), resolved: at(3), priority: 'High' }),
		issue('A-2', 'done', { created: at(1), resolved: at(9), priority: 'High' }),
		{ ...issue('A-3', 'done', { created: at(1), resolved: at(2) }), status: { id: '9', name: 'Not Needed', cat: 'done' } } as Issue
	];
	expect(byCat(list)).toEqual({ new: 0, indeterminate: 0, done: 2, dropped: 1 });
	expect(leadTimes(list, 'priority')).toEqual([{ label: 'High', median: 2, p85: 6, n: 2 }]);
});

test('epics: open ones with their cached children, the longest still first; a story with sub-tasks is none', async () => {
	const { epics } = await import('#lib/modules/issue/model/insights.ts');
	const e1 = issue('E-1', 'new', { type: 'Epic', updated: '2026-01-01T00:00:00Z' });
	const e2 = issue('E-2', 'indeterminate', { type: 'Epic', updated: '2026-02-01T00:00:00Z' });
	const kid = (k: string, cat: Issue['status']['cat'], parent: string, updated: string) => issue(k, cat, { parent: { key: parent } as Issue['parent'], updated });
	const story = issue('S-1', 'new');
	const sub = { ...kid('S-2', 'new', 'S-1', '2026-01-01T00:00:00Z'), type: 'Sub-task' } as Issue;
	const all = [e1, e2, kid('A-1', 'done', 'E-1', '2026-03-01T00:00:00Z'), kid('A-2', 'new', 'E-1', '2026-01-05T00:00:00Z'), issue('E-3', 'done', { type: 'Epic' }), story, sub];
	const out = epics(all, all);
	expect(out.map((e) => e.issue.key)).toEqual(['E-2', 'E-1']);
	expect(out[1]).toMatchObject({ total: 2, counts: { new: 1, indeterminate: 0, done: 1 }, last: '2026-03-01T00:00:00Z' });
});

test('bizDays: a weekend does not count', async () => {
	const { bizDays } = await import('#lib/modules/issue/model/insights.ts');
	const at = (d: number, h = 12) => new Date(2026, 11, d, h).getTime(); // Dec 4 a Friday
	expect(bizDays(at(4), at(7))).toBe(1);
	expect(bizDays(at(5), at(6))).toBe(0);
	expect(bizDays(at(7), at(7, 18))).toBe(0.25);
});

test('onTime: resolved by the end of the due day is on time; late by business days, the latest first', async () => {
	const { onTime } = await import('#lib/modules/issue/model/insights.ts');
	const done = (k: string, due: string | null, resolved: string) => issue(k, 'done', { due, resolved: new Date(resolved).toISOString() });
	const r = onTime([done('A-1', '2026-12-04', '2026-12-04T20:00:00'), done('A-2', '2026-12-04', '2026-12-08T12:00:00'), done('A-3', null, '2026-12-01T12:00:00'), issue('A-4', 'new', { due: '2026-12-01' }), done('A-5', '2026-12-04', '2026-12-05T13:07:00')]);
	// A-5: due Friday, deployed Saturday: no business day late
	expect(r).toMatchObject({ measured: 3, onTime: 2, coverage: 3 / 4 });
	expect(r.late.map((l) => [l.issue.key, Math.round(l.by * 10) / 10])).toEqual([['A-2', 1.5]]);
});

test('clauseOf, within: a row as JQL; the done ones of the period and every open one', async () => {
	const { clauseOf, within } = await import('#lib/modules/issue/model/insights.ts');
	expect(clauseOf('assignee', '-')).toBe('assignee is EMPTY');
	expect(clauseOf('type', 'Bug "big"')).toBe('issuetype = "Bug \\"big\\""');
	const old = new Date(2026, 10, 1).toISOString();
	const list = [issue('A-1', 'done', { resolved: old }), issue('A-2', 'done', { resolved: new Date(2026, 11, 5).toISOString() }), issue('A-3', 'new', { updated: old })];
	expect(within(list, 14, now).map((i) => i.key)).toEqual(['A-2', 'A-3']);
});

test('digest: counts, then the overdue with their links', async () => {
	const { digest } = await import('#lib/modules/issue/model/insights.ts');
	const list = [issue('A-1', 'done', { summary: 'Shipped [$2K]' }), issue('A-2', 'new', { summary: 'Late', due: '2026-12-01' })];
	const lines = digest('Team', list, list, 14, { b: (s) => `*${s}*`, issue: (i) => `<${i.key}>` }, now);
	expect(lines[0]).toBe('*Team*, the last 14 days');
	expect(lines[1]).toBe('• Done 1 · in progress 0 · to do 1');
	expect(lines).toContain('• *Overdue 1*');
	expect(lines).toContain('    ◦ <A-2>');
	expect(lines.at(-1)).toBe('• Value: $2K shipped · $0 under way · $0 waiting');
});
