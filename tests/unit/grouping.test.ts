// bun test: a list sorted by priority, status, assignee
import { expect, test } from 'bun:test';
import { group } from '#lib/modules/issue/model/grouping.ts';
import type { Issue } from '#lib/shared/jira/api.ts';

const issue = (key: string, priority: string | null, cat: Issue['status']['cat'], assignee?: string) =>
	({ key, summary: key, priority, status: { id: cat, name: cat, cat }, assignee: assignee ? { id: assignee, name: assignee } : null }) as Issue;
const list = [issue('A-1', 'Low', 'done', 'Bo'), issue('A-2', null, 'new'), issue('A-3', 'Highest', 'indeterminate', 'Al'), issue('A-4', 'Custom', 'new', 'Cy')];
const keys = (order: Parameters<typeof group>[2]) => group(list, 'none', order)[0].issues.map((i) => i.key);

test('sorts by priority, highest first, unknown names then none last', () => {
	expect(keys('priority')).toEqual(['A-3', 'A-1', 'A-4', 'A-2']);
});

test('sorts by status To do → Done, by assignee with the unassigned last', () => {
	expect(keys('status')).toEqual(['A-2', 'A-4', 'A-3', 'A-1']);
	expect(keys('assignee')).toEqual(['A-3', 'A-1', 'A-4', 'A-2']);
});

test("Jira's order stays as it is", () => {
	expect(keys('jira')).toEqual(['A-1', 'A-2', 'A-3', 'A-4']);
});
