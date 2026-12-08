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
