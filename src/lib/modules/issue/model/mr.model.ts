// GitLab merge requests an issue links to, and their pipelines: asked of GitLab through /api/gitlab with the user's own
// read_api token, one per GitLab host.
import { atom } from 'nanostores';
import * as db from '#lib/shared/db/db.ts';
import type { Issue } from '#lib/shared/jira/api.ts';
import type { Event } from './events.ts';

/**
 * `pipeline`: GitLab's status of the head pipeline (success, failed, running, pending, canceled…), null with none.
 * `job`: the first failed job of a failed pipeline. `ref`: GitLab's full reference, `acme/app!12`. `at`: when it was
 * merged, closed or else opened. `files`: how many it changes, as GitLab counts them ("1000+").
 */
export type Mr = {
	state: 'opened' | 'merged' | 'closed' | 'locked';
	title: string;
	draft?: boolean;
	ref?: string;
	at?: string;
	files?: string;
	pipeline: string | null;
	pipelineUrl?: string;
	job?: { name: string; url: string };
};
/** By the MR's URL: the MR, `token` while that GitLab has no token here, or Jira's/GitLab's error. */
export type MrState = Mr | { token: string } | { error: string };

export const mrs = atom<Record<string, MrState>>({});

/** Pipelines that ended while Jiro was open, as Inbox's lines; kept in SQLite (the last 100: Inbox shows two weeks). */
export const pipelineEvents = atom<Event[]>([]);

/** The MRs list rows link to, by issue key: what each sync read from the fields an MR link was seen in. */
export const linked = atom<Record<string, string[]>>({});

const MR = /^https:\/\/([^/]+)\/(.+?)\/-\/merge_requests\/(\d+)/;
const ANY_MR = /https:\/\/[^\s"\\]+?\/-\/merge_requests\/\d+/g;

/** The MR a link is to, as `mrs` keys it (no /diffs, no #note); undefined for any other link. */
export const mrUrl = (href: string | undefined) => href?.match(MR)?.[0];

/** The merge requests the issue links to, in any of its fields (an "MR" field, a URL field), once it was opened. */
export const mrLinks = (i: Issue): string[] => [
	...new Set(
		Object.values(i.props ?? {})
			.flatMap((p) => p.items.map((it) => mrUrl(it.href)))
			.filter((u): u is string => !!u)
	)
];

/** The issue's MRs: from its opened fields, and from what the last sync of its list read (`l`: `linked`). */
export const mrsOf = (i: Issue, l: Record<string, string[]>) => [...new Set([...mrLinks(i), ...(l[i.key] ?? [])])];

/** The fields an MR link was ever seen in, kept in SQLite: a wiped cache (a new SCHEMA) doesn't forget them. */
export const mrFieldIds = atom<string[]>([]);
/** The site's fields an MR link likely goes in, by their names, asked of Jira once and kept; null till then. */
export const mrGuess = atom<string[] | null>(null);

// "MR", "MR url", "Merge request", "Pull requests", "GitLab MR": a text or URL field; MR and PR in capitals ("Mrs" isn't)
const mrName = (name: string) => /merge.?requests?|pull.?requests?|gitlab/i.test(name) || /\b(MR|PR)s?\b/.test(name);
/** The fields of the site's (api/2/field) whose name says they hold MR links, and whose type can. */
export const guessMrFields = (all: Array<{ id: string; name: string; schema?: { type?: string; items?: string } }>) =>
	all.filter((f) => mrName(f.name) && (f.schema?.type === 'string' || f.schema?.type === 'any' || (f.schema?.type === 'array' && f.schema.items === 'string'))).map((f) => f.id);

/**
 * The fields an MR link is in, as far as Jiro knows: by their names, and the ones it was seen in in the opened issues
 * and before. A list's sync asks for these too, so the rows show the pipelines without the issues being opened.
 */
export function mrFields(all: Record<string, Issue>) {
	const opened = Object.values(all).flatMap((i) => Object.entries(i.props ?? {}).flatMap(([id, p]) => (p.items.some((it) => mrUrl(it.href)) ? [id] : [])));
	const seen = [...new Set([...mrFieldIds.get(), ...opened])];
	if (seen.length > mrFieldIds.get().length) mrFieldIds.set(seen), db.set('mrFields', seen);
	return [...new Set([...seen, ...(mrGuess.get() ?? [])])];
}

/** The MRs in a field's raw value, whatever its type (a URL, text, a document). */
export const mrsIn = (v: unknown) => [...new Set((JSON.stringify(v ?? null).match(ANY_MR) ?? []).map((u) => mrUrl(u)!))];

// asked this recently: not again (a pipeline runs for minutes)
const FRESH = 60_000;
// a pipeline still going: asked again this often, till it ends
const POLL = 30_000;
const GOING = new Set(['created', 'pending', 'preparing', 'waiting_for_resource', 'scheduled', 'waiting_for_callback', 'running']);
const asked = new Map<string, number>();
const polling = new Map<string, ReturnType<typeof setTimeout>>();
// the issue each MR was asked for: whose Inbox line its pipeline's end is
const issueOf = new Map<string, string>();
// four at a time: a list of issues mustn't fire fifty at GitLab
// ponytail: a request or two per MR; GitLab's GraphQL takes a project's MRs in one, if lists of hundreds come
const LANES = 4;
const lanes: Promise<unknown>[] = Array.from({ length: LANES }, () => Promise.resolve());
let lane = 0;
/** `job` after what the next lane is doing; answers when it is done. */
function queued(job: () => Promise<unknown>) {
	const i = lane++ % LANES;
	return (lanes[i] = lanes[i].then(job));
}

const set = (url: string, s: MrState) => mrs.set({ ...mrs.get(), [url]: s });

async function failedJob(host: string, project: number, pipeline: number): Promise<Mr['job']> {
	// ponytail: the pipeline's own jobs; a failure in a child pipeline shows only as the bridge job that started it
	const res = await fetch(`/api/gitlab/${host}/api/v4/projects/${project}/pipelines/${pipeline}/jobs?scope[]=failed`).catch(() => null);
	const jobs: any[] = res?.ok ? await res.json() : [];
	return jobs[0] && { name: jobs[0].name, url: jobs[0].web_url };
}

/**
 * Asks GitLab for the MR and its pipeline, unless it was asked lately (`force`: anyway); a pipeline still going is
 * asked again until it ends, and its end is a line in Inbox. `key`: the issue it is for.
 */
export function loadMr(url: string, key?: string, force = false) {
	const m = url.match(MR);
	if (key) issueOf.set(url, key);
	if (!m || (!force && Date.now() - (asked.get(url) ?? 0) < FRESH)) return Promise.resolve();
	asked.set(url, Date.now());
	const [, host, project, iid] = m;
	return queued(async () => {
		try {
			const res = await fetch(`/api/gitlab/${host}/api/v4/projects/${encodeURIComponent(project)}/merge_requests/${iid}`);
			const d: any = await res.json().catch(() => ({}));
			if (d.token === false) return set(url, { token: host });
			if (!res.ok) return set(url, { error: d.error ?? d.message ?? `GitLab answered ${res.status}` });
			const p = d.head_pipeline;
			const pipeline: string | null = p?.status ?? null;
			const job = pipeline === 'failed' ? await failedJob(host, p.project_id, p.id) : undefined;
			const was = mrs.get()[url];
			const at = d.merged_at ?? d.closed_at ?? d.created_at;
			set(url, { state: d.state, title: d.title, draft: d.draft, ref: d.references?.full, at, files: d.changes_count ?? undefined, pipeline, pipelineUrl: p?.web_url, job });
			if (pipeline && GOING.has(pipeline)) {
				clearTimeout(polling.get(url));
				polling.set(url, setTimeout(() => loadMr(url, undefined, true), POLL));
			}
			const issue = issueOf.get(url);
			const ended = pipeline === 'failed' || pipeline === 'success';
			if (issue && ended && was && 'pipeline' in was && was.pipeline && GOING.has(was.pipeline)) {
				const text = pipeline === 'failed' ? `Pipeline failed${job ? `: ${job.name}` : ''}` : 'Pipeline passed';
				const e: Event = { key: issue, id: `p${p.id}`, at: new Date().toISOString(), who: null, kind: pipeline === 'failed' ? 'failed' : 'passed', text };
				pipelineEvents.set([e, ...pipelineEvents.get()].slice(0, 100));
				db.set('pipelines', pipelineEvents.get());
			}
		} catch {
			// offline: what was known stays
			asked.delete(url);
		}
	});
}

/** Keeps a token for the GitLab `url` is on, then asks again for every MR there. */
export async function connectGitlab(url: string, token: string) {
	const res = await fetch('/api/gitlab/token', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ url, token }) });
	if (!res.ok) throw new Error(((await res.json().catch(() => ({}))) as { error?: string }).error ?? `${res.status}`);
	const host = new URL(url).host;
	for (const u of Object.keys(mrs.get())) if (new URL(u).host === host) loadMr(u, undefined, true);
}
