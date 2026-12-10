// bun test: which fields show, from Jira's shapes and a project's fill, with no field names
import { expect, test } from 'bun:test';
import { arrange, pinsOf, quiet, rebuild, stats } from '#lib/shared/jira/fields.ts';
import { items, normalize } from '#lib/shared/jira/api.ts';

test('items reads any field by its shape', () => {
	expect(items({ accountId: 'a', displayName: 'Ann' }, { type: 'user' })).toEqual([{ user: { id: 'a', name: 'Ann', avatar: undefined } }]);
	expect(items([{ value: 'x' }, { name: 'v1' }], { type: 'array', items: 'option' })).toEqual([{ text: 'x' }, { text: 'v1' }]);
	expect(items({ value: 'A', child: { value: 'B' } })).toEqual([{ text: 'A › B' }]);
	expect(items('2026-01-02', { type: 'date' })).toEqual([{ at: '2026-01-02' }]);
	expect(items('VN-12')).toEqual([{ key: 'VN-12' }]);
	expect(items('https://git/mr/1')).toEqual([{ text: 'https://git/mr/1', href: 'https://git/mr/1' }]);
	expect(items({ originalEstimate: '2h' })).toEqual([]); // nothing to name it by
	expect(items('{}')).toEqual([]);
	expect(items([])).toEqual([]);
});

test('arrange: telling values and often-filled empties show, the rest goes under More', () => {
	const fields = { team: { name: 'Team', schema: { type: 'team' } }, rag: { name: 'RAG', schema: { type: 'option' } }, qa: { name: 'QA', schema: { type: 'user' } }, odd: { name: 'Odd', schema: { type: 'string' } } };
	const sample = Array.from({ length: 20 }, (_, n) => ({
		fields: { team: { name: `T${n % 4}` }, rag: { value: 'Green' }, qa: n < 12 ? { accountId: `q${n}`, displayName: 'Q' } : null, odd: n === 0 ? 'x' : null }
	}));
	const meta = { at: 0, ...stats(sample, fields) };
	expect(meta.fields.rag).toMatchObject({ fill: 1, distinct: 1, only: 'Green' });

	const props = { team: { name: 'Team', items: [{ text: 'T1' }] }, rag: { name: 'RAG', items: [{ text: 'Green' }] } };
	const a = arrange(props, meta);
	expect(a.shown.map((r) => r.id)).toEqual(['team', 'qa']); // qa: empty, but 60% of issues have it
	expect(a.more.map((r) => r.id)).toEqual(['rag', 'odd']); // the one value everyone has; rarely filled
	// a value that differs from everyone's tells something
	expect(arrange({ rag: { name: 'RAG', items: [{ text: 'Red' }] } }, meta).shown.map((r) => r.id)).toContain('rag');
	// one value, but on one issue of twenty: that is information, not a default
	expect(arrange({ odd: { name: 'Odd', items: [{ text: 'x' }] } }, meta).shown.map((r) => r.id)).toContain('odd');
	expect(arrange(props)).toEqual({ shown: [], more: [] });
});

test('normalize keeps other fields as props, links from this side, the parent', () => {
	const st = { id: '1', name: 'Open', statusCategory: { key: 'new' } };
	const i = normalize({
		key: 'A-1',
		names: { customfield_1: 'Team', summary: 'Summary' },
		schema: { customfield_1: { type: 'team' }, summary: { type: 'string' } },
		fields: {
			summary: 's',
			status: st,
			customfield_1: { name: 'Orion' },
			parent: { key: 'A-0', fields: { summary: 'Epic', status: st } },
			issuelinks: [{ type: { inward: 'is blocked by', outward: 'blocks' }, inwardIssue: { key: 'A-2', fields: { summary: 'x', status: st } } }]
		}
	});
	expect(i.props).toEqual({ customfield_1: { name: 'Team', items: [{ text: 'Orion' }] } });
	expect(i.parent?.key).toBe('A-0');
	expect(i.links?.[0]).toMatchObject({ label: 'is blocked by', issue: { key: 'A-2' } });
});

test('arrange: an empty field shows when most issues at the same stage have it', () => {
	const fields = { mr: { name: 'MR url', schema: { type: 'string' } } };
	const st = (key: string) => ({ statusCategory: { key } });
	// 10 to do without an MR, 10 done with one: 50% overall
	const sample = Array.from({ length: 20 }, (_, n) => ({ fields: { status: st(n < 10 ? 'new' : 'done'), mr: n < 10 ? null : `https://git/${n}` } }));
	const meta = { at: 0, ...stats(sample, fields) };
	expect(meta.stages).toEqual({ new: 10, done: 10 });
	expect(arrange({}, meta, {}, 'new').shown).toEqual([]);
	expect(arrange({}, meta, {}, 'done').shown.map((r) => r.id)).toEqual(['mr']);
	// a stage the sample barely has: the overall share decides
	expect(arrange({}, meta, {}, 'indeterminate').shown.map((r) => r.id)).toEqual(['mr']);
});

test('arrange leaves out a twin of what Jiro shows itself, same name and value', () => {
	const meta = { at: 0, n: 20, fields: { cf: { name: 'Labels', schema: { type: 'array', items: 'string' }, fill: 0.5, distinct: 5 } } };
	const props = { cf: { name: 'Labels', items: [{ text: 'a' }, { text: 'b' }] } };
	expect(arrange(props, meta, { Labels: 'a|b' }).shown).toEqual([]);
	expect(arrange(props, meta, { Labels: 'a' }).shown.map((r) => r.id)).toEqual(['cf']); // different value: both
});

test("arrange: two fields of one name: an empty one under More, both filled apart, the custom one called so", () => {
	const f = (name: string) => ({ name, schema: { type: 'array', items: 'option' }, fill: 0.9, distinct: 5 });
	const meta = { at: 0, n: 20, fields: { components: f('Components'), customfield_1: f('Components') } };
	const a = arrange({ components: { name: 'Components', items: [{ text: 'Billing' }] } }, meta);
	expect(a.shown.map((r) => [r.id, r.name])).toEqual([['components', 'Components']]);
	expect(a.more.map((r) => [r.id, r.name])).toEqual([['customfield_1', 'Components (custom)']]);
	const both = arrange({ components: { name: 'Components', items: [{ text: 'Billing' }] }, customfield_1: { name: 'Components', items: [{ text: 'CDR' }] } }, meta);
	expect(both.shown.map((r) => r.name)).toEqual(['Components', 'Components (custom)']);
});

test('changelog items: names from `names`, dates as days, labels as added and removed', () => {
	const i = normalize({
		key: 'A-1',
		names: { duedate: 'Due date', labels: 'Labels' },
		schema: { duedate: { type: 'date' }, labels: { type: 'array', items: 'string' }, cf: { type: 'array', items: 'option' } },
		fields: { summary: 's', status: { id: '1', name: 'Open', statusCategory: { key: 'new' } } },
		changelog: {
			histories: [
				{
					id: '1',
					created: 't',
					items: [
						{ field: 'duedate', fieldId: 'duedate', fromString: null, toString: '2026-12-09 00:00:00.0' },
						{ field: 'labels', fieldId: 'labels', fromString: 'merged', toString: 'merged frontend' },
						{ field: 'Labels', fieldId: 'cf', fromString: 'front end,merged', toString: 'front end' }
					]
				}
			]
		}
	});
	expect(i.history?.[0].items).toEqual([
		{ id: 'duedate', field: 'Due date', from: null, to: '2026-12-09', date: true },
		{ id: 'labels', field: 'Labels', from: 'merged', to: 'merged frontend', added: ['frontend'], removed: [] },
		{ id: 'cf', field: 'Labels', from: 'front end,merged', to: 'front end', added: [], removed: ['merged'] }
	]);
});

test('quiet: changes of internal or one-value custom fields', () => {
	const meta = { at: 0, n: 20, fields: { cf_1: { name: 'Team', schema: {}, fill: 0.8, distinct: 6 }, customfield_2: { name: 'RAG', schema: {}, fill: 1, distinct: 1, only: 'x' } } };
	expect(quiet('customfield_9', meta)).toBe(true); // not on the edit screen: Rank
	expect(quiet('customfield_2', meta)).toBe(true);
	expect(quiet('status', meta)).toBe(false);
	expect(quiet('customfield_9')).toBe(false); // no meta yet
});

test('arrange: a pinned field shows whatever the stats; an empty one Jiro cannot edit, or a nameless twin, does not', () => {
	const meta = {
		at: 0,
		n: 20,
		fields: {
			due: { name: 'Due date', schema: { type: 'date' }, fill: 0.1, distinct: 2 },
			epic: { name: 'Epic Link', schema: { type: 'any' }, fill: 0.8, distinct: 5 },
			cf: { name: 'Labels', schema: { type: 'array', items: 'string' }, fill: 0.6, distinct: 5 }
		}
	};
	const a = arrange({}, meta, { Labels: 'a' });
	expect(a.shown).toEqual([]);
	expect(a.more.map((r) => r.id)).toEqual(['due', 'epic']); // the empty Labels twin is gone; Epic Link can't be set here
	expect(arrange({}, meta, { Labels: 'a' }, undefined, ['due', 'epic']).shown.map((r) => r.id)).toEqual(['epic', 'due']);
});

test("pinsOf reads Jira's pinned-fields preference in any shape it comes", () => {
	expect(pinsOf('["customfield_10020","duedate"]')).toEqual(['customfield_10020', 'duedate']);
	expect(pinsOf(JSON.stringify('["duedate"]'))).toEqual(['duedate']); // a JSON string of a JSON list
	expect(pinsOf('["ari:cloud:jira:abc:field/customfield_10001"]')).toEqual(['customfield_10001']);
	expect(pinsOf('duedate, customfield_7')).toEqual(['duedate', 'customfield_7']);
	expect(pinsOf('')).toEqual([]);
	expect(pinsOf('{}')).toEqual([]);
});

test("arrange: a field pinned in Jira shows like one pinned in Jiro", () => {
	const meta = { at: 0, n: 20, fields: { due: { name: 'Due date', schema: { type: 'date' }, fill: 0.1, distinct: 2 } }, pinned: ['due'] };
	expect(arrange({}, meta).shown.map((r) => r.id)).toEqual(['due']);
});

test('rebuild: a field is put back from what it showed; options by name, a team not at all', () => {
	const opts = [
		{ id: '1', name: 'Lyra' },
		{ id: '2', name: 'Orion' }
	];
	expect(rebuild('option', [{ text: 'Orion' }], opts)?.body).toEqual({ id: '2' });
	expect(rebuild('option', [], opts)?.body).toBeNull();
	expect(rebuild('option', [{ text: 'Gone' }], opts)).toBeNull();
	expect(rebuild('options', [{ text: 'Lyra' }, { text: 'Orion' }], opts)?.body).toEqual([{ id: '1' }, { id: '2' }]);
	expect(rebuild('labels', [{ text: 'a' }, { text: 'b' }])?.body).toEqual(['a', 'b']);
	expect(rebuild('date', [{ at: '2026-12-10' }])?.body).toBe('2026-12-10');
	expect(rebuild('user', [{ user: { id: 'u1', name: 'Ann' } }], [], false)?.body).toEqual({ name: 'u1' });
	expect(rebuild('text', [{ key: 'A-1' }])?.body).toBe('A-1');
	expect(rebuild('team', [{ text: 'Lyra' }])).toBeNull();
});
