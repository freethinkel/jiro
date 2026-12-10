// bun test: Filter's facets, any of a kind and all kinds.
import { expect, test } from 'bun:test';
import { matches } from '#lib/modules/views/model/display.model.ts';
import type { Issue } from '#lib/shared/jira/api.ts';

const issue = { status: { name: 'Open' }, type: 'Bug', labels: ['ui', 'web'] } as Issue;

test('facets: none passes all; any of one kind; every kind must match', () => {
	expect(matches([], issue)).toBe(true);
	expect(matches(['s:Open', 's:Done'], issue)).toBe(true);
	expect(matches(['s:Done'], issue)).toBe(false);
	expect(matches(['s:Open', 't:Bug', 'l:web'], issue)).toBe(true);
	expect(matches(['s:Open', 't:Story'], issue)).toBe(false);
});

test('withFilter: people and facets as JQL, before ORDER BY', async () => {
	const { withFilter } = await import('#lib/modules/views/model/display.model.ts');
	expect(withFilter('project = A ORDER BY updated DESC', [], [])).toBe('project = A ORDER BY updated DESC');
	expect(withFilter('project = A ORDER BY updated DESC', ['ann', '-'], ['s:In Review', 't:Bug', 'l:ui'])).toBe(
		'(project = A) AND ((assignee in ("ann") OR assignee is EMPTY) AND status in ("In Review") AND issuetype in ("Bug") AND labels in ("ui")) ORDER BY updated DESC'
	);
});
