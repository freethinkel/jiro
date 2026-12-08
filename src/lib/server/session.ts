import type { Cookies } from '@sveltejs/kit';

/** Where Jira is and how to sign in to it: Cloud takes an email and an API token, Server/DC a personal access token. */
export type Session = { site: string; kind: 'cloud' | 'server'; email?: string; token: string };

// ponytail: the token sits in the cookie as is (httpOnly, https only, same site); encrypt it with a Worker secret if the
// cookie ever leaves the browser (logs, a shared machine's profile)
const COOKIE = 'jiro';

export function read(cookies: Cookies): Session | null {
	try {
		return JSON.parse(cookies.get(COOKIE) ?? '');
	} catch {
		return null;
	}
}

export const save = (cookies: Cookies, s: Session) =>
	cookies.set(COOKIE, JSON.stringify(s), { path: '/', httpOnly: true, sameSite: 'strict', maxAge: 60 * 60 * 24 * 365 });

export const drop = (cookies: Cookies) => cookies.delete(COOKIE, { path: '/' });

const base64 = (s: string) => btoa(String.fromCharCode(...new TextEncoder().encode(s)));

export const authorization = (s: Session) =>
	s.kind === 'cloud' ? `Basic ${base64(`${s.email}:${s.token}`)}` : `Bearer ${s.token}`;
