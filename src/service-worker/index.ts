// The app's own files from the cache, so it opens offline and at once; Jira's data is IndexedDB's, never cached here.
import { self } from '$app/service-worker';
import { version } from '$app/env';
import { immutable, assets } from '$app/manifest';
import { resolve } from '$app/paths';

const CACHE = `jiro-${version}`;
const ASSETS = [...immutable.map((a) => resolve(a.path)), ...assets.map((a) => resolve(a.path))];

self.addEventListener('install', (e) => e.waitUntil(caches.open(CACHE).then((c) => c.addAll(ASSETS))));

self.addEventListener('activate', (e) =>
	e.waitUntil(caches.keys().then((keys) => Promise.all(keys.filter((k) => k !== CACHE).map((k) => caches.delete(k)))))
);

self.addEventListener('fetch', (e) => {
	const url = new URL(e.request.url);
	if (e.request.method !== 'GET' || url.origin !== location.origin || url.pathname.startsWith('/api/')) return;
	e.respondWith(
		(async () => {
			const cache = await caches.open(CACHE);
			if (ASSETS.includes(url.pathname)) {
				const hit = await cache.match(url.pathname);
				if (hit) return hit;
			}
			// the page itself: the network's when there is one (a deploy's new shell), else the last one seen
			try {
				const res = await fetch(e.request);
				if (res.ok) void cache.put(e.request.mode === 'navigate' ? '/' : e.request, res.clone());
				return res;
			} catch (err) {
				const hit = await cache.match(e.request.mode === 'navigate' ? '/' : e.request);
				if (hit) return hit;
				throw err;
			}
		})()
	);
});
