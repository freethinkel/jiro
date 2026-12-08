// GitLab merge requests an issue links to, and their pipelines: asked of GitLab through /api/gitlab with the user's own
// read_api token, one per GitLab host.
import { atom } from 'nanostores';
import type { Issue } from '#lib/shared/jira/api.ts';

/** `pipeline`: GitLab's status of the head pipeline (success, failed, running, pending, canceled…), null with none. */
export type Mr = { state: 'opened' | 'merged' | 'closed' | 'locked'; title: string; pipeline: string | null; pipelineUrl?: string };
/** By the MR's URL: the MR, `token` while that GitLab has no token here, or Jira's/GitLab's error. */
export type MrState = Mr | { token: string } | { error: string };

export const mrs = atom<Record<string, MrState>>({});

const MR = /^https:\/\/([^/]+)\/(.+?)\/-\/merge_requests\/(\d+)/;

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

// asked this recently: not again (a pipeline runs for minutes)
const FRESH = 60_000;
const asked = new Map<string, number>();
// one at a time: a list of issues mustn't fire fifty at GitLab
let line: Promise<unknown> = Promise.resolve();

const set = (url: string, s: MrState) => mrs.set({ ...mrs.get(), [url]: s });

/** Asks GitLab for the MR and its pipeline, unless it was asked lately (`force`: anyway). */
export function loadMr(url: string, force = false) {
	const m = url.match(MR);
	if (!m || (!force && Date.now() - (asked.get(url) ?? 0) < FRESH)) return line;
	asked.set(url, Date.now());
	const [, host, project, iid] = m;
	return (line = line.then(async () => {
		try {
			const res = await fetch(`/api/gitlab/${host}/api/v4/projects/${encodeURIComponent(project)}/merge_requests/${iid}`);
			const d: any = await res.json().catch(() => ({}));
			if (d.token === false) return set(url, { token: host });
			if (!res.ok) return set(url, { error: d.error ?? d.message ?? `GitLab answered ${res.status}` });
			set(url, { state: d.state, title: d.title, pipeline: d.head_pipeline?.status ?? null, pipelineUrl: d.head_pipeline?.web_url });
		} catch {
			// offline: what was known stays
			asked.delete(url);
		}
	}));
}

/** Keeps a token for the GitLab `url` is on, then asks again for every MR there. */
export async function connectGitlab(url: string, token: string) {
	const res = await fetch('/api/gitlab/token', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ url, token }) });
	if (!res.ok) throw new Error(((await res.json().catch(() => ({}))) as { error?: string }).error ?? `${res.status}`);
	const host = new URL(url).host;
	for (const u of Object.keys(mrs.get())) if (new URL(u).host === host) loadMr(u, true);
}
