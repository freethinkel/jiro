// bun test: durations as Jira writes them, and the cookie seal
import { expect, test } from 'bun:test';
import { dur, normalize, secs } from '#lib/shared/jira/api.ts';
import { seal, unseal } from '#lib/server/seal.ts';

test('a duration reads as Jira writes it, and back', () => {
	expect(secs('1h 30m')).toBe(5400);
	expect(secs('1d')).toBe(8 * 3600);
	expect(secs('1w 2d')).toBe(7 * 8 * 3600);
	expect(secs('1.5h')).toBe(5400);
	expect(secs('45')).toBe(45 * 60);
	expect(secs('soon')).toBeNaN();
	expect(secs('1h soon')).toBeNaN();
	expect(dur(5400)).toBe('1h 30m');
	expect(dur(9 * 3600)).toBe('1d 1h');
	expect(dur(0)).toBe('0m');
});

test('time tracking, watching and a link id come with an opened issue', () => {
	const i = normalize({
		key: 'A-1',
		fields: {
			status: { id: '1', name: 'Open' },
			timetracking: { timeSpentSeconds: 3600, originalEstimateSeconds: 7200, remainingEstimateSeconds: 3600 },
			watches: { isWatching: true, watchCount: 3 },
			issuelinks: [{ id: 9, type: { inward: 'is blocked by', outward: 'blocks' }, outwardIssue: { key: 'A-2', fields: {} } }]
		}
	});
	expect(i.time).toEqual({ spent: 3600, estimate: 7200, remaining: 3600 });
	expect([i.watching, i.watchers]).toEqual([true, 3]);
	expect(i.links?.[0]).toMatchObject({ id: '9', label: 'blocks' });
});

test('a sealed cookie opens with its secret only; one never sealed reads as it is', async () => {
	const s = await seal('{"token":"x"}', 'secret');
	expect(s.startsWith('v1.')).toBe(true);
	expect(s).not.toContain('token');
	expect(await unseal(s, 'secret')).toBe('{"token":"x"}');
	expect(await unseal(s, 'other')).toBeNull();
	expect(await unseal(s.slice(0, -2) + (s.endsWith('A') ? 'BB' : 'AA'), 'secret')).toBeNull();
	expect(await unseal('[]', 'secret')).toBe('[]');
	expect(await seal('[]')).toBe('[]');
});
