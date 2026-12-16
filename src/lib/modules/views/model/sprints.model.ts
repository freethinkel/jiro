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
