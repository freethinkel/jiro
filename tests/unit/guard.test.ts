// bun test: what the proxies may call, and how they pass a file on
import { expect, test } from 'bun:test';
import { inert, listed } from '#lib/server/guard.ts';

test('the proxies call listed hosts only', () => {
	// no JIRO_HOSTS: Jira Cloud and gitlab.com
	expect(listed('acme.atlassian.net')).toBe(true);
	expect(listed('gitlab.com')).toBe(true);
	expect(listed('jira.acme.com')).toBe(false);
	for (const host of ['127.0.0.1:8110', 'localhost', 'atlassian.net.evil.com', 'evilatlassian.net', 'gitlab.com@evil.com', 'gitlab.com/x', ''])
		expect(listed(host)).toBe(false);

	const hosts = ' *.atlassian.net, Jira.Acme.com:8443 ,,gitlab.acme.com';
	expect(listed('jira.acme.com:8443', hosts)).toBe(true);
	expect(listed('JIRA.acme.com:8443', hosts)).toBe(true);
	expect(listed('jira.acme.com', hosts)).toBe(false);
	expect(listed('gitlab.acme.com', hosts)).toBe(true);
	expect(listed('gitlab.com', hosts)).toBe(false);
});

test('a file that could run as a page is passed on sandboxed', () => {
	for (const type of ['text/html; charset=utf-8', 'image/svg+xml', 'application/xml', 'application/xhtml+xml', 'text/plain', 'application/octet-stream'])
		expect(inert(type)['Content-Security-Policy']).toBe('sandbox');
	for (const type of ['image/png', 'video/mp4', 'audio/mpeg', 'application/pdf', 'application/json;charset=UTF-8'])
		expect(inert(type)['Content-Security-Policy']).toBeUndefined();
	expect(inert('image/png')['X-Content-Type-Options']).toBe('nosniff');
});
