// A Scrum board's sprints: the active and those to come, which its backlog lists (empty ones too); starting one,
// completing it, making the next. Moving one issue between them is an edit (edit.model.ts's toSprint).
import { atom } from 'nanostores';
import * as db from '#lib/shared/db/db.ts';
import { api, type Sprint } from '#lib/shared/jira/api.ts';
import { issues } from '#lib/modules/issue/model/issue.model.ts';

/** Per board id: its sprints not yet completed, in Jira's order (the active first). */
export const sprints = atom<Record<number, Sprint[]>>({});

const sprintFrom = (s: any): Sprint => ({ id: s.id, name: s.name, state: s.state, start: s.startDate, end: s.endDate, goal: s.goal || undefined });

/** Reads the board's open sprints again. ponytail: the first 50; a board with more to come lists the rest by their issues */
export async function boardSprints(board: number) {
	const r = await api('GET', `agile/1.0/board/${board}/sprint?state=active,future&maxResults=50`);
	sprints.set({ ...sprints.get(), [board]: r.values.map(sprintFrom) });
	db.set('sprints', sprints.get());
}

const DAY = 86_400_000;

/** Starts a sprint now, to its planned end if one is set and still ahead, else for two weeks (Jira's default). */
export async function startSprint(board: number, s: Sprint) {
	const now = new Date();
	const end = s.end && new Date(s.end) > now ? s.end : new Date(+now + 14 * DAY).toISOString();
	await api('POST', `agile/1.0/sprint/${s.id}`, { state: 'active', startDate: now.toISOString(), endDate: end });
	await boardSprints(board);
}

/**
 * Completes the sprint: its issues not done go first to `to` (a sprint to come, or the backlog: null), 50 at a time as
 * Jira takes them. Not queued offline: completing needs Jira there.
 */
export async function completeSprint(board: number, s: Sprint, open: string[], to: Sprint | null) {
	for (let i = 0; i < open.length; i += 50) await api('POST', to ? `agile/1.0/sprint/${to.id}/issue` : 'agile/1.0/backlog/issue', { issues: open.slice(i, i + 50) });
	await api('POST', `agile/1.0/sprint/${s.id}`, { state: 'closed' });
	// the done ones leave the backlog with it; the sync that follows has their new `updated`
	const all = { ...issues.get() };
	for (const i of Object.values(all)) if (i.sprint?.id === s.id) all[i.key] = { ...i, sprint: open.includes(i.key) ? to && { id: to.id, name: to.name, state: to.state } : null };
	issues.set(all);
	await boardSprints(board);
}

/** The name after the last sprint's: its number plus one ("DEMO Sprint 4" → "DEMO Sprint 5"), else "<board> Sprint 1". */
export const nextName = (last: string | undefined, board: string) => (last?.match(/\d+$/) ? last.replace(/\d+$/, (n) => String(+n + 1)) : `${board} Sprint 1`);

/** Makes a sprint to come on the board, named after its last one. */
export async function createSprint(board: number, boardName: string) {
	const name = nextName(sprints.get()[board]?.at(-1)?.name, boardName);
	await api('POST', 'agile/1.0/sprint', { name, originBoardId: board });
	await boardSprints(board);
}

/** An issue of a sprint's report; `added`: put in after the sprint started. */
export type ReportIssue = { key: string; summary: string; type: string; status: string; done: boolean; estimate: number | null; added: boolean };
export type Burn = { at: number; left: number };
/**
 * A sprint's report, as Jira's Sprint report page has it: its issues completed, not, and taken out, and how much was
 * left each moment (`unit`: the board's estimate, as story points; null: counted in issues).
 */
export type SprintReport = {
	name: string;
	goal?: string;
	start: number;
	end: number;
	/** When it was completed; none while it runs. */
	done?: number;
	unit: string | null;
	burn: Burn[];
	completed: ReportIssue[];
	open: ReportIssue[];
	removed: ReportIssue[];
};
/** A completed sprint on the velocity chart: what it set out to do and what it did, in the board's estimate. */
export type Velocity = { id: number; name: string; committed: number; completed: number };

/**
 * How much was left of the sprint at each change from its start (`c`: Jira's scope change burndown): an issue counts
 * from being added till done or taken out, by its estimate if any issue has one, else as one.
 */
export function burndown(c: any): { unit: string | null; burn: Burn[] } {
	const events = Object.entries<any[]>(c.changes ?? {}).map(([at, list]) => [+at, list] as const).sort((a, b) => a[0] - b[0]);
	const points = events.some(([, l]) => l.some((x) => x.statC?.newValue));
	const state = new Map<string, { in: boolean; done: boolean; est: number }>();
	const left = () => [...state.values()].reduce((n, s) => n + (s.in && !s.done ? (points ? s.est : 1) : 0), 0);
	const burn: Burn[] = [];
	for (const [at, list] of events) {
		if (at > c.startTime && !burn.length) burn.push({ at: c.startTime, left: left() });
		for (const x of list) {
			const s = state.get(x.key) ?? { in: false, done: false, est: 0 };
			if ('added' in x) s.in = !!x.added;
			if (x.column) s.done = !!x.column.done;
			if (x.statC) s.est = x.statC.newValue ?? 0;
			state.set(x.key, s);
		}
		if (at >= c.startTime) burn.push({ at, left: left() });
	}
	if (!burn.length) burn.push({ at: c.startTime, left: left() });
	return { unit: points ? (c.statisticField?.name ?? 'Points') : null, burn };
}

const reportIssue =
	(added: Record<string, boolean>) =>
	(i: any): ReportIssue => ({
		key: i.key,
		summary: i.summary ?? '',
		type: i.typeName ?? '',
		status: i.statusName ?? i.status?.name ?? '',
		done: !!i.done,
		estimate: i.estimateStatistic?.statFieldValue?.value ?? null,
		added: !!added[i.key]
	});

/**
 * A sprint's report and burndown, read from Jira Software's own report pages' data.
 * ponytail: those are undocumented (greenhopper's `rapid/charts`, Cloud's and DC's alike) and asked anew each time:
 * gone, the report says Jira refused; kept in SQLite if reports must open offline
 */
export async function sprintReport(board: number, sprint: number): Promise<SprintReport> {
	const q = `rapidViewId=${board}&sprintId=${sprint}`;
	const [r, c] = await Promise.all([api('GET', `greenhopper/1.0/rapid/charts/sprintreport?${q}`), api('GET', `greenhopper/1.0/rapid/charts/scopechangeburndownchart?${q}`)]);
	const of = reportIssue(r.contents.issueKeysAddedDuringSprint ?? {});
	return {
		name: r.sprint.name,
		goal: r.sprint.goal || undefined,
		start: c.startTime,
		end: c.endTime,
		done: c.completeTime || undefined,
		...burndown(c),
		completed: (r.contents.completedIssues ?? []).map(of),
		open: (r.contents.issuesNotCompletedInCurrentSprint ?? []).map(of),
		removed: (r.contents.puntedIssues ?? []).map(of)
	};
}

/** The board's last completed sprints, the oldest first, as Jira's velocity chart has them. */
export async function velocity(board: number): Promise<Velocity[]> {
	const r = await api('GET', `greenhopper/1.0/rapid/charts/velocity?rapidViewId=${board}`);
	const stat = r.velocityStatEntries ?? {};
	return (r.sprints ?? [])
		.map((s: any) => ({ id: s.id, name: s.name, committed: stat[s.id]?.estimated?.value ?? 0, completed: stat[s.id]?.completed?.value ?? 0, n: s.sequence ?? s.id }))
		.sort((a: any, b: any) => a.n - b.n)
		.map(({ n, ...v }: any) => v);
}
