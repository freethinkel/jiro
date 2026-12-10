// bun test: a view past CAP syncs its first CAP issues, and STEP more each time its list's end asks
import { expect, test } from 'bun:test';
import { useSite } from '#lib/shared/jira/api.ts';
import { CAP, cut, extent, lists, more, sync } from '#lib/modules/views/model/index.ts';
import { me } from '#lib/modules/session/model/index.ts';

useSite('https://demo.atlassian.net');
const ALL = Array.from({ length: 6500 }, (_, n) => `A-${n + 1}`);
const raw = (key: string) => ({ key, fields: { summary: key, status: { id: '1', name: 'Open', statusCategory: { key: 'new' } }, project: { key: 'A', name: 'A' }, updated: 't' } });

// Cloud's search: pages of 100 by token; a key search answers those keys
globalThis.fetch = (async (url: string, init?: RequestInit) => {
	if (!url.includes('/search/jql')) return new Response('[]');
	const body = JSON.parse(init!.body as string);
	if (body.jql.startsWith('key in')) return new Response(JSON.stringify({ issues: body.jql.slice(8, -1).split(',').map(raw) }));
	const from = Number(body.nextPageToken ?? 0);
	const page = ALL.slice(from, from + 100);
	return new Response(JSON.stringify({ issues: page.map(raw), nextPageToken: from + 100 < ALL.length ? String(from + 100) : undefined }));
}) as typeof fetch;

test('a view past CAP: its first CAP, then 1000 more a time till Jira has no more', async () => {
	me.set({ user: { id: 'u', name: 'U' }, site: 'https://demo.atlassian.net', kind: 'cloud' });
	const view = { id: 'big', name: 'Big', jql: 'project = A' };
	await sync(view, true);
	expect(lists.get().big.keys).toHaveLength(CAP);
	expect(cut(lists.get(), extent.get(), 'big')).toBe(true);

	expect(await more(view)).toBe(true);
	expect(lists.get().big.keys).toHaveLength(CAP + 1000);
	expect(await more(view)).toBe(true);
	expect(lists.get().big.keys).toHaveLength(6500);
	expect(cut(lists.get(), extent.get(), 'big')).toBe(false);
	expect(await more(view)).toBe(false);
});
