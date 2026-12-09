import type { Cookies } from '@sveltejs/kit';
import { JIRO_SECRET } from '$app/env/private';
import { seal, unseal } from './seal.ts';

// GitLab tokens by host (gitlab.com, a company's own): read_api personal access tokens, as the Jira ones are kept
// sealed with JIRO_SECRET when it is set, as session.ts keeps Jira's
const COOKIE = 'jiro-gitlab';

export async function tokens(cookies: Cookies): Promise<Record<string, string>> {
	try {
		return JSON.parse(await unseal(cookies.get(COOKIE) ?? '', JIRO_SECRET) || '{}');
	} catch {
		return {};
	}
}

export const saveToken = async (cookies: Cookies, host: string, token: string) =>
	cookies.set(COOKIE, await seal(JSON.stringify({ ...(await tokens(cookies)), [host]: token }), JIRO_SECRET), { path: '/', httpOnly: true, sameSite: 'strict', maxAge: 60 * 60 * 24 * 365 });
