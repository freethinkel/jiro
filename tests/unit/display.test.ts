// bun test: Filter's facets, any of a kind and all kinds.
import { expect, test } from 'bun:test';
import { matches } from '#lib/modules/views/model/display.model.ts';
import type { Issue } from '#lib/shared/jira/api.ts';

const issue = { status: { name: 'Open' }, type: 'Bug', labels: ['ui', 'web'], project: { key: 'A', name: 'Apps' }, priority: 'High', reporter: { id: 'ann', name: 'Ann' } } as Issue;

test('facets: none passes all; any of one kind; every kind must match', () => {
	expect(matches([], issue)).toBe(true);
	expect(matches(['s:Open', 's:Done'], issue)).toBe(true);
	expect(matches(['s:Done'], issue)).toBe(false);
	expect(matches(['s:Open', 't:Bug', 'l:web'], issue)).toBe(true);
	expect(matches(['s:Open', 't:Story'], issue)).toBe(false);
	expect(matches(['y:High', 'j:A', 'r:ann'], issue)).toBe(true);
	expect(matches(['y:Low'], issue)).toBe(false);
	expect(matches(['r:bob'], { ...issue, reporter: null })).toBe(false);
	expect(matches(['v:bob'], issue)).toBe(false);
	expect(matches(['v:bob'], { ...issue, reviewers: [{ id: 'bob', name: 'Bob' }] })).toBe(true);
});

test('withFilter: people and facets as JQL, before ORDER BY', async () => {
	const { withFilter } = await import('#lib/modules/views/model/display.model.ts');
	expect(withFilter('project = A ORDER BY updated DESC', [], [])).toBe('project = A ORDER BY updated DESC');
	expect(withFilter('project = A ORDER BY updated DESC', ['ann', '-'], ['s:In Review', 't:Bug', 'l:ui'])).toBe(
		'(project = A) AND ((assignee in ("ann") OR assignee is EMPTY) AND status in ("In Review") AND issuetype in ("Bug") AND labels in ("ui")) ORDER BY updated DESC'
	);
	expect(withFilter('project = A', [], ['y:High', 'j:B', 'r:ann'])).toBe('(project = A) AND (priority in ("High") AND project in ("B") AND reporter in ("ann"))');
	// reviewers by the site's field; left out where it has none
	expect(withFilter('project = A', [], ['v:bob'], 'customfield_9')).toBe('(project = A) AND (cf[9] in ("bob"))');
	expect(withFilter('project = A', [], ['v:bob'])).toBe('project = A');
});

test("doneOf: a view's JQL without its unresolved clause, narrowed to the done of 90 days; none for a view that keeps them", async () => {
	const { doneOf } = await import('#lib/modules/views/model/views.model.ts');
	const v = (jql: string) => doneOf({ id: 'p', name: 'P', jql })?.jql;
	expect(v('project = "VN" AND resolution = Unresolved ORDER BY updated DESC')).toBe('(project = "VN") AND (statusCategory = Done AND updated >= -90d) ORDER BY updated DESC');
	expect(v('resolution is EMPTY AND assignee = currentUser()')).toBe('(assignee = currentUser()) AND (statusCategory = Done AND updated >= -90d)');
	expect(v('resolution = Unresolved ORDER BY created')).toBe('(statusCategory = Done AND updated >= -90d) ORDER BY created');
	expect(v('project = VN ORDER BY updated DESC')).toBeUndefined();
	// a board's: its done statuses left out, and Kanban's sub-query of unreleased versions
	expect(v('(project = VN AND status = "Team Review" AND status NOT IN (Done, Closed)) AND (fixVersion in unreleasedVersions() OR fixVersion is EMPTY) ORDER BY Rank ASC')).toBe(
		'((project = VN AND status = "Team Review")) AND (statusCategory = Done AND updated >= -90d) ORDER BY Rank ASC'
	);
	expect(v('project = VN AND statusCategory != Done')).toBe('(project = VN) AND (statusCategory = Done AND updated >= -90d)');
	expect(v('statusCategory = "Team Review"')).toBeUndefined();
});

test('Team: a facet by the team’s name; in Search, the site’s Team field by the team’s id, left out where there is none', async () => {
	expect(matches(['m:Lyra'], { ...issue, team: 'Lyra' } as Issue)).toBe(true);
	expect(matches(['m:Lyra'], issue)).toBe(false);
	const { searchView, teamField } = await import('#lib/modules/views/model/views.model.ts');
	teamField.set('customfield_10001');
	expect(searchView('', { team: ['t-1', 't-2'] }).jql).toBe('cf[10001] in ("t-1", "t-2") ORDER BY updated DESC');
	teamField.set(null);
	expect(searchView('', { team: ['t-1'], status: ['Open'] }).jql).toBe('status in ("Open") ORDER BY updated DESC');
	teamField.set(undefined);
});
