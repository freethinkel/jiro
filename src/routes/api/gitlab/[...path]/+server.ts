import { json } from '@sveltejs/kit';
import { tokens } from '#lib/server/gitlab.ts';
import type { RequestHandler } from './$types';

/**
 * GET /api/gitlab/<host>/api/v4/<path> → https://<host>/api/v4/<path> with the token kept for that host. Reads only,
 * and only of a GitLab the user gave a token for: no open proxy. 401 with `token: false`: none for that host yet.
 */
export const GET: RequestHandler = async ({ url, cookies }) => {
	// the raw path: a project's path comes encoded (group%2Fapp), which the route's decoded params would lose
	const [host, ...rest] = url.pathname.slice('/api/gitlab/'.length).split('/');
	const path = rest.join('/');
	const token = (await tokens(cookies))[host];
	if (!token) return json({ error: `No GitLab token for ${host}`, token: false }, { status: 401 });
	if (!path.startsWith('api/v4/')) return json({ error: 'Only GitLab’s API' }, { status: 400 });
	try {
		const res = await fetch(`https://${host}/${path}${url.search}`, { headers: { 'PRIVATE-TOKEN': token } });
		return new Response(res.body, { status: res.status, headers: { 'Content-Type': res.headers.get('Content-Type') ?? 'application/json', 'Cache-Control': 'no-store' } });
	} catch {
		return json({ error: `Can’t reach ${host}` }, { status: 502 });
	}
};
