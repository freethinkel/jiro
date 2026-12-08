// Search: words are Jira's text search, JQL goes as it is.
import { expect, test } from 'bun:test';
import { searchView } from '#lib/modules/views/model/index.ts';

test('words search the text; JQL is kept, newest first unless it orders itself; nothing typed asks nothing', () => {
	expect(searchView('  login "button" ').jql).toBe('text ~ "login \\"button\\"*" ORDER BY updated DESC');
	expect(searchView('project = ABC AND status = Open').jql).toBe('project = ABC AND status = Open ORDER BY updated DESC');
	expect(searchView('assignee is EMPTY').jql).toBe('assignee is EMPTY ORDER BY updated DESC');
	expect(searchView('labels in (ui)').jql).toBe('labels in (ui) ORDER BY updated DESC');
	expect(searchView('status = Open ORDER BY rank').jql).toBe('status = Open ORDER BY rank');
	expect(searchView('in and order').jql).toBe('text ~ "in and order*" ORDER BY updated DESC');
	expect(searchView('  ').jql).toBe('');
});

test('the fields make JQL: any of a field, every field; typed JQL in brackets, its ORDER BY kept last', () => {
	expect(searchView('', { project: ['ABC', 'DEF'], status: ['To Do'], assignee: ['me', 'none', 'u1'] }).jql).toBe(
		'project in ("ABC", "DEF") AND status in ("To Do") AND assignee in (currentUser(), EMPTY, "u1") ORDER BY updated DESC'
	);
	expect(searchView('login', { issuetype: ['Bug'] }).jql).toBe('text ~ "login*" AND issuetype in ("Bug") ORDER BY updated DESC');
	expect(searchView('a = 1 OR b = 2 order by created', { labels: ['x'] }).jql).toBe('(a = 1 OR b = 2) AND labels in ("x") ORDER BY created');
	expect(searchView('', { status: [] }).jql).toBe('');
});
