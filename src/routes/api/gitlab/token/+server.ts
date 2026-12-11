import { json } from '@sveltejs/kit';
import { JIRO_HOSTS } from '$app/env/private';
import { reachable, saveToken } from '#lib/server/gitlab.ts';
import { reach } from '#lib/server/guard.ts';
import type { RequestHandler } from './$types';

/** { url: any URL on the GitLab, token }: checks the token against /user and keeps it for that GitLab's host. */
export const POST: RequestHandler = async ({ request, cookies }) => {
	const b = (await request.json().catch(() => ({}))) as { url?: string; token?: string };
	let host: string;
	try {
		const u = new URL(String(b.url));
		if (u.protocol !== 'https:') throw new Error();
		host = u.host;
	} catch {
		return json({ error: 'Not a GitLab address' }, { status: 400 });
	}
	// before anything is fetched: the server calls no host its owner didn't list
	if (!reachable(host)) return json({ error: `This Jiro isn’t set up to reach ${host}: whoever runs it adds the host to JIRO_HOSTS` }, { status: 400 });
	const token = String(b.token ?? '').trim();
	if (!token) return json({ error: 'Paste a token' }, { status: 400 });
	let res: Response;
	try {
		({ res } = await reach(`https://${host}/api/v4/user`, { headers: { 'PRIVATE-TOKEN': token } }, JIRO_HOSTS));
	} catch {
		return json({ error: `Can’t reach ${host}` }, { status: 502 });
	}
	if (!res.ok) return json({ error: `${host} refused the token (${res.status}): it needs the read_api scope` }, { status: 401 });
	await saveToken(cookies, host, token);
	return json({});
};
