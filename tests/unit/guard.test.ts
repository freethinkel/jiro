// bun test: what the proxies may call, and how they pass a file on
import { expect, test } from 'bun:test';
import { dial, inert, listed, local, reach } from '#lib/server/guard.ts';

test('a connection is refused as it opens when its name answers on the server\'s network', async () => {
	const ask = (host: string, all: boolean) => new Promise<[Error | null, unknown]>((ok) => dial(host, { all }, (e, a) => ok([e, a])));
	for (const host of ['localhost', '127.0.0.1', '::1']) expect((await ask(host, false))[0]?.message).toContain("server's network");
	expect(await ask('8.8.8.8', false)).toEqual([null, '8.8.8.8']);
	expect(await ask('8.8.8.8', true)).toEqual([null, [{ address: '8.8.8.8', family: 4 }]]);
});

test('the proxies call any host, or with JIRO_HOSTS the listed ones only', () => {
	// no JIRO_HOSTS: any host (its address is reach's to check), and nothing that reads as another
	for (const host of ['acme.atlassian.net', 'gitlab.com', 'jira.acme.com', 'ci.acme.net:8443']) expect(listed(host)).toBe(true);
	for (const host of ['gitlab.com@evil.com', 'gitlab.com/x', '']) expect(listed(host)).toBe(false);
	for (const host of ['127.0.0.1:8110', 'localhost', 'atlassian.net.evil.com', 'evilatlassian.net']) expect(listed(host, '*.atlassian.net,gitlab.com')).toBe(false);

	const hosts = ' *.atlassian.net, Jira.Acme.com:8443 ,,gitlab.acme.com';
	expect(listed('jira.acme.com:8443', hosts)).toBe(true);
	expect(listed('JIRA.acme.com:8443', hosts)).toBe(true);
	expect(listed('jira.acme.com', hosts)).toBe(false);
	expect(listed('gitlab.acme.com', hosts)).toBe(true);
	expect(listed('gitlab.com', hosts)).toBe(false);
});

test('with no list, nothing on the server\'s own network is fetched', async () => {
	for (const ip of ['127.0.0.1', '10.1.2.3', '172.20.0.1', '192.168.1.10', '169.254.169.254', '100.64.0.1', '0.0.0.0', '::1', 'fd00::1', 'fe80::1', '::ffff:127.0.0.1'])
		expect(local(ip)).toBe(true);
	for (const ip of ['8.8.8.8', '23.88.68.151', '2606:4700::1111', '172.32.0.1']) expect(local(ip)).toBe(false);
	for (const url of ['https://localhost/', 'https://127.0.0.1:8443/', 'https://[::1]/', 'http://gitlab.com/']) await expect(reach(url)).rejects.toThrow();
});

test('a file that could run as a page is passed on sandboxed', () => {
	for (const type of ['text/html; charset=utf-8', 'image/svg+xml', 'application/xml', 'application/xhtml+xml', 'text/plain', 'application/octet-stream'])
		expect(inert(type)['Content-Security-Policy']).toBe('sandbox');
	for (const type of ['image/png', 'video/mp4', 'audio/mpeg', 'application/pdf', 'application/json;charset=UTF-8'])
		expect(inert(type)['Content-Security-Policy']).toBeUndefined();
	expect(inert('image/png')['X-Content-Type-Options']).toBe('nosniff');
});
