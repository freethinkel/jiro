import { json, type Cookies } from '@sveltejs/kit';
import { JIRO_DEMO, JIRO_HOSTS } from '$app/env/private';
import { DEMO } from '#lib/server/demo.ts';
import { reach } from '#lib/server/guard.ts';
import { authorization, reachable, save, type Session } from '#lib/server/session.ts';
import type { RequestHandler } from './$types';

const demo = async (cookies: Cookies) => (await save(cookies, DEMO), json({ user: { id: 'kai', name: 'Kai Lindqvist' }, site: DEMO.site, kind: DEMO.kind }));

/** The made-up Jira (JIRO_DEMO) signs in with no form: the sign-in page asks here first. Otherwise there is none. */
export const GET: RequestHandler = ({ cookies }) => (JIRO_DEMO ? demo(cookies) : json({}, { status: 404 }));

/** Checks the credentials against Jira's /myself and keeps them in the session cookie; answers who signed in. */
export const POST: RequestHandler = async ({ request, cookies }) => {
	// the made-up Jira: whatever was typed signs in to it
	if (JIRO_DEMO) return demo(cookies);
	const b = (await request.json().catch(() => ({}))) as Record<string, unknown>;
	const kind = b.kind === 'server' ? 'server' : 'cloud';
	let url: URL;
	try {
		url = new URL(String(b.site ?? '').trim());
	} catch {
		return json({ error: 'Enter Jira’s address, like https://acme.atlassian.net' }, { status: 400 });
	}
	if (url.protocol !== 'https:') return json({ error: 'Jira must be on https' }, { status: 400 });
	// before anything is fetched: the server calls no host its owner didn't list
	if (!reachable(url)) return json({ error: `This Jiro isn’t set up to reach ${url.host}: whoever runs it adds the host to JIRO_HOSTS` }, { status: 400 });

	// Server/DC may live under a path (https://host/jira)
	const s: Session = {
		site: (url.origin + url.pathname).replace(/\/+$/, ''),
		kind,
		email: kind === 'cloud' ? String(b.email ?? '').trim() : undefined,
		token: String(b.token ?? '').trim()
	};
	if (!s.token || (kind === 'cloud' && !s.email)) return json({ error: 'Fill in every field' }, { status: 400 });

	let res: Response;
	try {
		({ res } = await reach(`${s.site}/rest/api/2/myself`, { headers: { Authorization: authorization(s), Accept: 'application/json' } }, JIRO_HOSTS));
	} catch {
		// 400, not 502: the address is the user's to fix, and Cloudflare's tunnel swaps a 502's body for its own page
		return json({ error: `Can’t reach ${s.site}` }, { status: 400 });
	}
	if (res.status === 401 || res.status === 403) {
		const hint = kind === 'cloud' ? ': the email must be the one of the Atlassian account that made the token' : '';
		return json({ error: `Jira refused these credentials${hint}` }, { status: 401 });
	}
	const me = (res.ok ? await res.json().catch(() => null) : null) as { displayName?: string; accountId?: string; name?: string; key?: string; avatarUrls?: Record<string, string> } | null;
	if (!me?.displayName) return json({ error: `That doesn’t look like Jira (${res.status})` }, { status: 400 });

	await save(cookies, s);
	// who signed in where, for `docker logs jiro` on kuzyo; never the token
	console.log(`${new Date().toISOString()} login ${s.site} ${me.displayName} <${s.email ?? me.name ?? me.key}>`);
	return json({ user: { id: me.accountId ?? me.name ?? me.key, name: me.displayName, avatar: me.avatarUrls?.['48x48'] }, site: s.site, kind });
};
