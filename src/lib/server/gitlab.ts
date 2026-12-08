import type { Cookies } from '@sveltejs/kit';

// GitLab tokens by host (gitlab.com, a company's own): read_api personal access tokens, as the Jira ones are kept
// ponytail: as they are in the cookie, as session.ts keeps Jira's; encrypt both together if that ever changes
const COOKIE = 'jiro-gitlab';

export function tokens(cookies: Cookies): Record<string, string> {
	try {
		return JSON.parse(cookies.get(COOKIE) ?? '{}');
	} catch {
		return {};
	}
}

export const saveToken = (cookies: Cookies, host: string, token: string) =>
	cookies.set(COOKIE, JSON.stringify({ ...tokens(cookies), [host]: token }), { path: '/', httpOnly: true, sameSite: 'strict', maxAge: 60 * 60 * 24 * 365 });
