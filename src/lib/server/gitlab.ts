import type { Cookies } from '@sveltejs/kit';
import { JIRO_HOSTS, JIRO_SECRET } from '$app/env/private';
import { listed } from './guard.ts';
import { seal, unseal } from './seal.ts';

// GitLab tokens by host (gitlab.com, a company's own): read_api personal access tokens, as the Jira ones are kept
// sealed with JIRO_SECRET when it is set, as session.ts keeps Jira's
const COOKIE = 'jiro-gitlab';

/** Whether `host` is a GitLab the proxy may call (guard.ts). */
export const reachable = (host: string) => listed(host, JIRO_HOSTS);

/** The tokens by host. The cookie is the browser's to write: a host in it the proxy may not call has none. */
export async function tokens(cookies: Cookies): Promise<Record<string, string>> {
	try {
		const all: Record<string, unknown> = JSON.parse(await unseal(cookies.get(COOKIE) ?? '', JIRO_SECRET) || '{}');
		return Object.fromEntries(Object.entries(all).filter((e): e is [string, string] => typeof e[1] === 'string' && reachable(e[0])));
	} catch {
		return {};
	}
}

export const saveToken = async (cookies: Cookies, host: string, token: string) =>
	cookies.set(COOKIE, await seal(JSON.stringify({ ...(await tokens(cookies)), [host]: token }), JIRO_SECRET), { path: '/', httpOnly: true, sameSite: 'strict', maxAge: 60 * 60 * 24 * 365 });
