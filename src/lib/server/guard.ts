// What keeps the two proxies (Jira's, GitLab's) from being turned on the server's own network, or on the page.

const DEFAULT = '*.atlassian.net,gitlab.com';

/**
 * Whether the proxies may call `host` (a URL's host, with its port if it has one): one on the JIRO_HOSTS list
 * (`hosts`), by name or as `*.domain`. The server fetches what a cookie names, and a cookie is the browser's to write:
 * without the list anyone could read the server's own network through it.
 * ponytail: a listed host's redirects are followed wherever they lead (Jira's files live on Atlassian's media hosts);
 * follow them by hand and check each hop if a listed host can't be trusted with that
 */
export function listed(host: string, hosts = DEFAULT): boolean {
	host = host.toLowerCase();
	// a host and nothing else: no `user@`, no path, nothing a URL would read as another host
	if (!/^[a-z0-9.-]+(:\d+)?$/.test(host)) return false;
	return hosts
		.split(',')
		.map((h) => h.trim().toLowerCase())
		.some((h) => (h.startsWith('*.') ? host.endsWith(h.slice(1)) : h !== '' && host === h));
}

// run nothing as they are; Chrome's PDF viewer does not open in a sandbox
const PASSIVE = /^(image\/(?!svg)|video\/|audio\/|application\/(pdf|json)\b)/i;

/**
 * Headers for an answer passed on from Jira or GitLab. A file there is any of its users' to upload, and a link opens it
 * under Jiro's own address: what a browser could run as a page (HTML, SVG, XML) is sandboxed, so it runs no script and
 * is no part of this origin, and nothing is taken for another type than it says.
 */
export const inert = (type: string): Record<string, string> => ({
	'X-Content-Type-Options': 'nosniff',
	...(PASSIVE.test(type) ? {} : { 'Content-Security-Policy': 'sandbox' })
});
