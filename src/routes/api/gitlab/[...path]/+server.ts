import { json } from '@sveltejs/kit';
import { JIRO_DEMO, JIRO_HOSTS } from '$app/env/private';
import { gitlab } from '#lib/server/demo.ts';
import { tokens } from '#lib/server/gitlab.ts';
import { inert, reach } from '#lib/server/guard.ts';
import type { RequestHandler } from './$types';

/**
 * GET /api/gitlab/<host>/api/v4/<path> → https://<host>/api/v4/<path> with the token kept for that host. Reads only,
 * and only of a GitLab outside the server's network (or on JIRO_HOSTS, if set) that the user gave a token for. 401 with `token: false`: none for that host yet.
 */
export const GET: RequestHandler = async ({ url, cookies }) => {
	// the raw path: a project's path comes encoded (group%2Fapp), which the route's decoded params would lose
	const [host, ...rest] = url.pathname.slice('/api/gitlab/'.length).split('/');
	const path = rest.join('/');
	// the made-up GitLab: no token asked for
	if (JIRO_DEMO) return gitlab(path);
	const token = (await tokens(cookies))[host];
	if (!token) return json({ error: `No GitLab token for ${host}`, token: false }, { status: 401 });
	if (!path.startsWith('api/v4/')) return json({ error: 'Only GitLab’s API' }, { status: 400 });
	try {
		const { res } = await reach(`https://${host}/${path}${url.search}`, { headers: { 'PRIVATE-TOKEN': token } }, JIRO_HOSTS);
		const type = res.headers.get('Content-Type') ?? 'application/json';
		return new Response(res.body, { status: res.status, headers: { 'Content-Type': type, 'Cache-Control': 'no-store', ...inert(type) } });
	} catch {
		return json({ error: `Can’t reach ${host}` }, { status: 502 });
	}
};
