import type { Cookies } from '@sveltejs/kit';

/** Where Jira is and how to sign in to it: Cloud takes an email and an API token, Server/DC a personal access token. */
export type Session = { site: string; kind: 'cloud' | 'server'; email?: string; token: string };

// ponytail: the tokens sit in the cookie as they are (httpOnly, https only, same site); encrypt them with a Worker secret
// if the cookie ever leaves the browser (logs, a shared machine's profile). A cookie holds 4 KB: about ten sites.
const COOKIE = 'jiro';

/** Every site signed in to. */
export function all(cookies: Cookies): Session[] {
	try {
		const s = JSON.parse(cookies.get(COOKIE) ?? '[]');
		// the cookie of one site, before there were several
		return Array.isArray(s) ? s : [s];
	} catch {
		return [];
	}
}

/**
 * The session of the site on `host`, as the proxy's URLs name it.
 * ponytail: by host, so two Server/DC sites under paths of one host (https://h/a, https://h/b) are one; key by the path
 * too if anyone has that
 */
export const read = (cookies: Cookies, host: string) => all(cookies).find((s) => new URL(s.site).host === host) ?? null;

const write = (cookies: Cookies, list: Session[]) =>
	list.length
		? cookies.set(COOKIE, JSON.stringify(list), { path: '/', httpOnly: true, sameSite: 'strict', maxAge: 60 * 60 * 24 * 365 })
		: cookies.delete(COOKIE, { path: '/' });

/** Adds the site, or replaces its credentials. */
export const save = (cookies: Cookies, s: Session) => write(cookies, [...all(cookies).filter((x) => x.site !== s.site), s]);

export const drop = (cookies: Cookies, site: string) => write(cookies, all(cookies).filter((x) => x.site !== site));

const base64 = (s: string) => btoa(String.fromCharCode(...new TextEncoder().encode(s)));

export const authorization = (s: Session) =>
	s.kind === 'cloud' ? `Basic ${base64(`${s.email}:${s.token}`)}` : `Bearer ${s.token}`;
