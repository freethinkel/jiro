// Releases: a project's versions, as Jira's Releases page has them. Each is a view of the issues that have it as their
// fix version, so a release lists, boards and counts like any other view.
import { atom } from 'nanostores';
import * as db from '#lib/shared/db/db.ts';
import { api, JiraError, type Issue, type View } from '#lib/shared/jira/api.ts';
import { fail, me, unreachable } from '#lib/modules/session/model/session.model.ts';

/** The Releases page: no issues of its own, the releases below. */
export const RELEASES: View = { id: 'releases', name: 'Releases', jql: '' };

/** The releases of the projects the user's issues are in: the ones to come by date, then the last few released. */
export const releases = atom<View[]>([]);

// how many released ones stay listed
const RELEASED = 5;

/**
 * Projects' versions as Jira gives them (`[project key, versions]`), read into views: the unreleased first, the soonest
 * first and the undated last; then the released, the latest first, `RELEASED` of them. Archived ones are left out.
 */
export function releasesOf(projects: Array<[string, any[]]>): View[] {
	const all = projects.flatMap(([project, versions]) =>
		versions
			.filter((v) => !v.archived)
			.map((v): View => ({ id: `r-${v.id}`, name: v.name, jql: `fixVersion = ${v.id} ORDER BY updated DESC`, release: { project, start: v.startDate ?? null, date: v.releaseDate ?? null, released: !!v.released } }))
	);
	const date = (v: View) => v.release!.date ?? '';
	const name = (a: View, b: View) => a.name.localeCompare(b.name, undefined, { numeric: true });
	const coming = all.filter((v) => !v.release!.released).sort((a, b) => (date(a) || '9').localeCompare(date(b) || '9') || name(a, b));
	const out = all.filter((v) => v.release!.released).sort((a, b) => date(b).localeCompare(date(a)) || name(b, a));
	return [...coming, ...out.slice(0, RELEASED)];
}

/** Today as Jira writes a day (`2026-12-10`), here. */
export const today = () => new Date(Date.now() - new Date().getTimezoneOffset() * 60_000).toISOString().slice(0, 10);

/** Past its date and not out. */
export const overdue = (v: View, now = today()) => !!v.release && !v.release.released && !!v.release.date && v.release.date < now;

const day = (d: string) => new Date(`${d}T00:00`).toLocaleDateString('en-US', { month: 'short', day: 'numeric' });

/**
 * A release in a line: its project, its dates (the start, when it has one, and the day it is due or went out), whether
 * it is late, and how many of its `issues` (as synced; none yet: not said) are done.
 */
export function releaseLine(v: View, issues: Issue[], now = today()): string {
	const r = v.release!;
	const done = issues.filter((i) => i.status.cat === 'done').length;
	return [
		r.project,
		r.date ? `${r.start ? `${day(r.start)} → ` : ''}${day(r.date)}` : r.start ? `from ${day(r.start)}` : 'no date',
		r.released ? 'released' : overdue(v, now) ? 'overdue' : '',
		issues.length ? `${done} of ${issues.length} done` : ''
	]
		.filter(Boolean)
		.join(' · ');
}

let found = 0;

/**
 * Reads the versions of `projects` (their keys) into `releases`, once an hour: they change rarely (`fresh`: sooner,
 * for the page that shows them).
 * ponytail: the first 10 projects, as the boards; a picker of projects if someone works in more
 */
export async function findReleases(projects: string[], fresh = 3600_000) {
	if (!me.get() || Date.now() - found < fresh) return;
	found = Date.now();
	const all: Array<[string, any[]]> = [];
	for (const p of projects.slice(0, 10)) {
		try {
			all.push([p, await api('GET', `api/2/project/${encodeURIComponent(p)}/versions`)]);
		} catch (e) {
			// no answer or a lost session is the page's to show, and the releases known stay; a project Jira won't
			// list the versions of just has none
			if (unreachable(e) || (e instanceof JiraError && e.status === 401)) return (found = 0), fail(e);
		}
	}
	releases.set(releasesOf(all));
	db.set('releases', releases.get());
}
