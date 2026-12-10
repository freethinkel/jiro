// Timeline's days: an issue's bar from its start date to its due date, on months around them and today. Days count
// from 1970-01-01 in UTC, so a Jira day (`2026-12-10`) is the same number in every time zone.
import type { Issue } from '#lib/shared/jira/api.ts';

const DAY = 86_400_000;

/** A Jira day (`2026-12-10`, or a time: its day) as days since 1970-01-01. */
export const dayOf = (s: string) => Math.round(Date.parse(`${s.slice(0, 10)}T00:00:00Z`) / DAY);
/** A counted day as a Date at its UTC midnight: read it with `timeZone: 'UTC'`. */
export const dateOf = (d: number) => new Date(d * DAY);

const monthOf = (d: number, by = 0) => Date.UTC(dateOf(d).getUTCFullYear(), dateOf(d).getUTCMonth() + by, 1) / DAY;

/** The first and last day of an issue's bar: start to due; with one of them, that day alone. Null: neither. */
export function span(i: Pick<Issue, 'start' | 'due'>): [number, number] | null {
	const a = i.start ?? i.due;
	const b = i.due ?? i.start;
	if (!a || !b) return null;
	const [x, y] = [dayOf(a), dayOf(b)];
	return x <= y ? [x, y] : [y, x];
}

export type Month = { start: number; days: number; label: string };

/** The months a timeline shows: a month before the earliest bar (or today) to a month after the latest. */
export function months(spans: [number, number][], now: number): Month[] {
	// ponytail: a bar years away widens the timeline to it; clamp the range if someone's dates are that far off
	let at = monthOf(Math.min(now, ...spans.map((s) => s[0])), -1);
	const end = monthOf(Math.max(now, ...spans.map((s) => s[1])), 2);
	const out: Month[] = [];
	for (; at < end; at = monthOf(at, 1))
		out.push({ start: at, days: monthOf(at, 1) - at, label: dateOf(at).toLocaleDateString('en-US', { month: 'short', year: 'numeric', timeZone: 'UTC' }) });
	return out;
}
