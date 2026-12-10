// bun test: Timeline's bars and months
import { expect, test } from 'bun:test';
import { dayOf, months, span } from '#lib/modules/issue/model/timeline.ts';

test('a bar runs start to due; one date is a day; none is no bar', () => {
	expect(span({ start: '2026-12-01', due: '2026-12-10' })).toEqual([dayOf('2026-12-01'), dayOf('2026-12-10')]);
	expect(span({ start: '2026-12-10', due: '2026-12-01' })).toEqual([dayOf('2026-12-01'), dayOf('2026-12-10')]);
	expect(span({ due: '2026-12-10' })).toEqual([dayOf('2026-12-10'), dayOf('2026-12-10')]);
	expect(span({ start: null, due: null })).toBeNull();
});

test('months run from a month before the first bar to a month after the last, today in them', () => {
	const m = months([[dayOf('2026-12-05'), dayOf('2027-01-20')]], dayOf('2026-12-10'));
	expect(m.map((x) => x.label)).toEqual(['Nov 2026', 'Dec 2026', 'Jan 2027', 'Feb 2027']);
	expect(m[0].start).toBe(dayOf('2026-11-01'));
	expect(m.map((x) => x.days)).toEqual([30, 31, 31, 28]);
	expect(months([], dayOf('2026-03-15')).map((x) => x.label)).toEqual(['Feb 2026', 'Mar 2026', 'Apr 2026']);
});
