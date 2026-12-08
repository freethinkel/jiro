// bun test: the sync's diff and Jira's JSON read into an issue
import { expect, test } from 'bun:test';
import { normalize, stale, type Issue } from '#lib/shared/jira/api.ts';

const raw = (key: string, updated: string, cat = 'indeterminate') => ({
	key,
	fields: {
		summary: `Fix ${key}`,
		status: { id: '3', name: 'In Review', statusCategory: { key: cat } },
		issuetype: { name: 'Bug' },
		priority: null,
		assignee: { accountId: 'a1', displayName: 'Ann Lee' },
		reporter: { name: 'bob', displayName: 'Bob' },
		project: { key: 'ABC', name: 'Alpha' },
		labels: ['ui'],
		created: '2026-12-01T10:00:00.000+0000',
		updated,
		description: null
	}
});

test('normalize reads Cloud and Server users, the status category, empty fields', () => {
	const i = normalize({ ...raw('ABC-1', 't1'), transitions: [{ id: '31', name: 'Done', to: { id: '4', name: 'Done', statusCategory: { key: 'done' } } }] });
	expect(i.status).toEqual({ id: '3', name: 'In Review', cat: 'indeterminate' });
	expect(i.assignee).toEqual({ id: 'a1', name: 'Ann Lee' });
	expect(i.reporter).toEqual({ id: 'bob', name: 'Bob' });
	expect(i.description).toBeNull();
	// a list's issue has no description field: no key, so spreading it over the cached one keeps the cached text
	const { description: _, ...listed } = raw('ABC-3', 't').fields;
	expect('description' in normalize({ key: 'ABC-3', fields: listed })).toBe(false);
	expect(i.comments).toBeUndefined();
	expect(i.transitions?.[0].to.cat).toBe('done');
	expect(normalize(raw('ABC-2', 't', 'undefined')).status.cat).toBe('new');
});

test('stale: only issues missing from the cache or updated since', () => {
	const cached: Record<string, Issue> = { 'ABC-1': normalize(raw('ABC-1', 't1')), 'ABC-2': normalize(raw('ABC-2', 't1')) };
	const fresh = [
		{ key: 'ABC-1', updated: 't1' },
		{ key: 'ABC-2', updated: 't2' },
		{ key: 'ABC-3', updated: 't1' }
	];
	expect(stale(cached, fresh)).toEqual(['ABC-2', 'ABC-3']);
});

test('board columns: one per status, To do → In progress → Done, drop targets added', async () => {
	const { columns } = await import('#lib/modules/issue/model/grouping.ts');
	const at = (key: string, id: string, name: string, cat: 'new' | 'indeterminate' | 'done') => ({ ...normalize(raw(key, 't')), status: { id, name, cat } });
	const issues = [at('A-1', '4', 'Done', 'done'), at('A-2', '1', 'Open', 'new'), at('A-3', '3', 'In Review', 'indeterminate'), at('A-4', '1', 'Open', 'new')];
	const cols = columns(issues, [{ id: '10', name: 'Backlog', cat: 'new' }, { id: '4', name: 'Done', cat: 'done' }]);
	expect(cols.map((c) => `${c.name}:${c.issues.length}`)).toEqual(['Open:2', 'Backlog:0', 'In Review:1', 'Done:1']);
	// Jira's config: its columns in its order, several statuses in one, statuses in no column left off
	const config = [{ name: 'Ready', statuses: ['10'] }, { name: 'Doing', statuses: ['1', '3'] }, { name: 'Shipped', statuses: ['99'] }];
	expect(columns(issues, [], config).map((c) => `${c.name}:${c.issues.length}:${c.cat}`)).toEqual(['Ready:0:new', 'Doing:3:new', 'Shipped:0:done']);
});

test('people: me first, then by count, unassigned last', async () => {
	const { people } = await import('#lib/shared/helpers/people.ts');
	const by = (key: string, who: string | null) => ({ ...normalize(raw(key, 't')), assignee: who ? { id: who, name: who } : null });
	const list = [by('A-1', 'ann'), by('A-2', null), by('A-3', 'bob'), by('A-4', 'bob'), by('A-5', 'me')];
	expect(people(list, 'me').map((p) => `${p.id}:${p.count}`)).toEqual(['me:1', 'bob:2', 'ann:1', '-:1']);
});

test('and: narrows JQL and keeps ORDER BY last', async () => {
	const { and } = await import('#lib/shared/jira/api.ts');
	expect(and('project = A ORDER BY Rank ASC', 'sprint in openSprints()')).toBe('(project = A) AND (sprint in openSprints()) ORDER BY Rank ASC');
	expect(and('ORDER BY Rank', 'x = 1')).toBe('(x = 1) ORDER BY Rank');
	expect(and('project = A', 'x = 1')).toBe('(project = A) AND (x = 1)');
});
