// Inbox's events: others' comments and changes, mine left out; a mention, my assignment and a status said as such.
import { expect, test } from 'bun:test';
import { eventsOf } from '#lib/modules/issue/model/index.ts';
import type { Issue } from '#lib/shared/jira/api.ts';

const ME = { id: 'me1', name: 'Egor' };
const ANN = { id: 'ann', name: 'Ann' };
const issue = (extra: Partial<Issue>): Issue =>
	({ key: 'A-1', summary: 'A', status: { id: '1', name: 'Open', cat: 'new' }, type: 'Task', priority: null, assignee: null, reporter: null, project: { key: 'A', name: 'A' }, labels: [], created: '', updated: '', ...extra }) as Issue;

test('others’ comments and changes, oldest first; mine and Rank are not news', () => {
	const events = eventsOf(
		issue({
			comments: [
				{ id: '1', author: ANN, created: '2026-12-02T10:00', body: { type: 'doc', content: [{ type: 'paragraph', content: [{ type: 'text', text: 'Looks' }, { type: 'text', text: 'good me1' }] }] } },
				{ id: '2', author: ANN, created: '2026-12-03T10:00', body: { type: 'doc', content: [{ type: 'paragraph', content: [{ type: 'mention', attrs: { id: 'me1', text: '@Egor' } }, { type: 'text', text: 'look' }] }] } },
				{ id: '3', author: ME, created: '2026-12-04T10:00', body: 'mine' },
				{ id: '4', author: ANN, created: '2026-12-05T10:00', body: 'ping [~me1] and me1 again' }
			],
			history: [
				{ id: '10', author: ANN, created: '2026-12-01T10:00', items: [{ field: 'status', from: 'Open', to: 'Done' }] },
				{ id: '11', author: ANN, created: '2026-12-01T11:00', items: [{ field: 'assignee', from: null, to: 'Egor' }] },
				{ id: '12', author: ANN, created: '2026-12-01T12:00', items: [{ field: 'Rank', from: null, to: null }] },
				{ id: '13', author: ME, created: '2026-12-01T13:00', items: [{ field: 'status', from: 'Done', to: 'Open' }] },
				{ id: '14', author: ANN, created: '2026-12-01T14:00', items: [{ field: 'labels', from: null, to: 'ui' }, { field: 'Sprint', from: null, to: '5' }] }
			]
		}),
		ME
	);
	expect(events.map((e) => [e.id, e.kind, e.text])).toEqual([
		['h10', 'status', 'Open → Done'],
		['h11', 'assigned', 'assigned it to you'],
		['h14', 'change', 'changed labels, Sprint'],
		['c1', 'comment', 'Looks good me1'],
		['c2', 'mention', '@Egor look'],
		['c4', 'mention', 'ping [~me1] and me1 again']
	]);
});
