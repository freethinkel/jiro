// bun test: a sync fetches in full only what changed; a refused transition rolls back. Jira is a fake fetch; IndexedDB is
// missing here, so the cache writes do nothing.
import { expect, test } from 'bun:test';
import { BUILTIN, issues, lists, me, open, sync, transition } from './store.ts';

const raw = (key: string, updated: string) => ({
	key,
	fields: { summary: key, status: { id: '1', name: 'To Do', statusCategory: { key: 'new' } }, project: { key: 'A', name: 'A' }, updated }
});

let calls: string[] = [];
let jira: Record<string, string> = {};

globalThis.fetch = (async (url: string, init?: RequestInit) => {
	const body = init?.body ? JSON.parse(String(init.body)) : {};
	calls.push(`${init?.method} ${url} ${body.jql ?? ''}`);
	if (url.includes('/issue/A-5?')) {
		// the slow half answers after the fast one: the issue shows before its transitions and changes
		if (url.includes('changelog')) {
			await Bun.sleep(20);
			return new Response(JSON.stringify({ key: 'A-5', fields: {}, transitions: [{ id: '31', name: 'Done', to: { id: '9', name: 'Done', statusCategory: { key: 'done' } } }], changelog: { histories: [{ id: 'h', created: 't', items: [{ field: 'status', fromString: 'Open', toString: 'Done' }] }] } }));
		}
		return new Response(JSON.stringify({ ...raw('A-5', 't'), names: {}, schema: {} }));
	}
	if (url.endsWith('/transitions')) return new Response(JSON.stringify({ errorMessages: ['Needs a resolution'] }), { status: 400 });
	const keys = body.jql.startsWith('key in') ? body.jql.slice(8, -1).split(',') : Object.keys(jira);
	return new Response(JSON.stringify({ issues: keys.map((k: string) => raw(k, jira[k])), isLast: true }));
}) as typeof fetch;

test('sync: one light search, then full fields only for new and changed issues', async () => {
	me.set({ user: { id: 'u', name: 'U' }, site: 'https://x.atlassian.net', kind: 'cloud' });
	const mine = BUILTIN[0];

	jira = { 'A-1': 't1', 'A-2': 't1' };
	await sync(mine, true);
	expect(lists.get().mine.keys).toEqual(['A-1', 'A-2']);
	expect(calls[1]).toContain('key in (A-1,A-2)');

	calls = [];
	jira = { 'A-1': 't1', 'A-2': 't2', 'A-3': 't1' };
	await sync(mine, true);
	expect(calls).toHaveLength(2);
	expect(calls[1]).toContain('key in (A-2,A-3)');
	expect(issues.get()['A-2'].updated).toBe('t2');

	calls = [];
	await sync(mine);
	expect(calls).toHaveLength(0); // synced under 30 s ago
});

test('transition: the status changes at once and comes back when Jira refuses', async () => {
	const to = { id: '9', name: 'Done', cat: 'done' as const };
	const p = transition('A-1', { id: '31', name: 'Done', to });
	expect(issues.get()['A-1'].status.name).toBe('Done');
	await expect(p).rejects.toThrow('Needs a resolution');
	expect(issues.get()['A-1'].status.name).toBe('To Do');
});

test('open: the issue shows from the fast half, transitions and changes join it; one fetch at a time', async () => {
	calls = [];
	const p = open('A-5');
	expect(open('A-5')).toBe(p); // a prefetch and the opening share it
	await Bun.sleep(5);
	expect(issues.get()['A-5'].summary).toBe('A-5');
	expect(issues.get()['A-5'].transitions).toBeUndefined();
	await p;
	expect(issues.get()['A-5'].transitions?.[0].to.cat).toBe('done');
	expect(issues.get()['A-5'].history?.[0].items[0].to).toBe('Done');
	expect(calls.filter((c) => c.includes('/issue/A-5?'))).toHaveLength(2);
});

test('look: unread once updated after the last look; most recent last', async () => {
	const { look, seen, unread } = await import('./store.ts');
	const i = issues.get()['A-1'];
	expect(unread(seen.get(), i)).toBe(false); // never opened
	look(i);
	look(issues.get()['A-2']);
	look(i);
	expect(Object.keys(seen.get()).slice(-2)).toEqual(['A-2', 'A-1']);
	expect(unread(seen.get(), { ...i, updated: `${i.updated}z` })).toBe(true);
});
