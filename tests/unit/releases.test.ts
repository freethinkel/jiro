// bun test: a project's versions as the sidebar lists them, and a release said in a line
import { expect, test } from 'bun:test';
import { overdue, releaseLine, releasesOf } from '#lib/modules/views/model/releases.model.ts';

const versions = [
	{ id: '1', name: '1.0', released: true, releaseDate: '2026-10-01' },
	{ id: '2', name: '1.1', released: true, releaseDate: '2026-11-01' },
	{ id: '3', name: '2.0', released: false, startDate: '2026-12-01', releaseDate: '2026-12-20' },
	{ id: '4', name: '1.10', released: false },
	{ id: '5', name: '1.9', released: false },
	{ id: '6', name: '1.2', released: false, releaseDate: '2026-12-05' },
	{ id: '7', name: '0.9', released: true, archived: true, releaseDate: '2026-01-01' }
];

test('releases: the ones to come by date, undated last; then the released, the latest first; none archived', () => {
	const all = releasesOf([['APP', versions]]);
	expect(all.map((v) => v.name)).toEqual(['1.2', '2.0', '1.9', '1.10', '1.1', '1.0']);
	expect(all[0]).toMatchObject({ id: 'r-6', jql: 'fixVersion = 6 ORDER BY updated DESC', release: { project: 'APP', date: '2026-12-05', released: false } });
	// the released ones kept: the last five
	const many = Array.from({ length: 8 }, (_, n) => ({ id: String(n), name: `0.${n}`, released: true, releaseDate: `2026-0${n + 1}-01` }));
	expect(releasesOf([['APP', many]]).map((v) => v.name)).toEqual(['0.7', '0.6', '0.5', '0.4', '0.3']);
});

test('a release in a line: its dates, whether it is late, how much is done', () => {
	const [late, next, undated, , out] = releasesOf([['APP', versions]]);
	const issue = (cat: string) => ({ status: { cat } }) as any;
	expect(overdue(late, '2026-12-10')).toBe(true);
	expect(overdue(next, '2026-12-10')).toBe(false);
	expect(overdue(out, '2026-12-10')).toBe(false);
	expect(releaseLine(late, [issue('done'), issue('new'), issue('done')], '2026-12-10')).toBe('APP · Dec 5 · overdue · 2 of 3 done');
	expect(releaseLine(next, [], '2026-12-10')).toBe('APP · Dec 1 → Dec 20');
	expect(releaseLine(undated, [], '2026-12-10')).toBe('APP · no date');
	expect(releaseLine(out, [issue('done')], '2026-12-10')).toBe('APP · Nov 1 · released · 1 of 1 done');
});
