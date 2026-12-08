import { persistentJSON, setPersistentEngine, windowPersistentEvents } from '@nanostores/persistent';
import { rest } from '#lib/shared/jira/api.ts';

/** A stable colour for a name (a project, a person): its hue spread by the golden angle, so close names differ. */
export function color(name: string) {
	let h = 0;
	for (const c of name) h = (Math.imul(h, 31) + c.codePointAt(0)!) >>> 0;
	return `hsl(${Math.floor((h * 137.508) % 360)} 45% 50%)`;
}

// localStorage for @nanostores/persistent, except that a full one drops the write instead of throwing it out of a click.
// No localStorage at all (blocked site data): the package keeps the values in memory on its own.
try {
	const ls = localStorage;
	setPersistentEngine(
		new Proxy(ls, {
			set(t, k, v) {
				try {
					t.setItem(String(k), v);
				} catch {}
				return true;
			}
		}),
		windowPersistentEvents
	);
} catch {}

/** A viewer's UI choice, kept in this browser as JSON under `jiro.<key>` and the same in every tab of it. */
export const kept = <T>(key: string, initial: T) => persistentJSON<T>(`jiro.${key}`, initial);

/** A Jira URL under the site's /rest/ as the proxy's path, for an <img>; null for anything else (Server's /secure/ avatars). */
export const proxied = (url: string | undefined, site: string | undefined) =>
	url && site && url.startsWith(`${site}/rest/`) ? rest(url.slice(site.length + 6)) : null;

export const initials =(name: string) =>
	name
		.split(/\s+/)
		.filter(Boolean)
		.slice(0, 2)
		.map((w) => w[0]!.toUpperCase())
		.join('');

export const day = (at: string) => new Date(at).toLocaleDateString('en-US', { month: 'short', day: 'numeric' });

export function ago(at: string) {
	const m = Math.max(0, Math.floor((Date.now() - Date.parse(at)) / 60000));
	return m < 1 ? 'just now' : m < 60 ? `${m}m ago` : m < 1440 ? `${Math.floor(m / 60)}h ago` : m < 43200 ? `${Math.floor(m / 1440)}d ago` : day(at);
}

/** A box on screen, as `getBoundingClientRect()` gives it. */
export type Box = { left: number; top: number; right: number; bottom: number };

/** Where a `w`×`h` popup goes under `anchor` (above when it doesn't fit), kept 8 px inside the viewport. From makiba. */
export function place(anchor: Box, w: number, h: number, vw: number, vh: number) {
	const below = anchor.bottom + 4;
	const y = below + h <= vh - 8 || anchor.top - 4 - h < 8 ? below : anchor.top - 4 - h;
	const clamp = (v: number, max: number) => Math.max(8, Math.min(v, max - 8));
	return { x: clamp(anchor.left, vw - w), y: clamp(y, vh - h) };
}

/** Closes a popover on a press or scroll outside `inside()`, a resize or leaving the window; returns the cleanup. */
export function dismissOn(inside: () => Array<Element | null | undefined>, onclose: () => void): () => void {
	const outside = (e: Event) => !inside().some((el) => el?.contains(e.target as Node)) && onclose();
	addEventListener('pointerdown', outside, true);
	addEventListener('scroll', outside, true);
	addEventListener('resize', onclose);
	addEventListener('blur', onclose);
	return () => {
		removeEventListener('pointerdown', outside, true);
		removeEventListener('scroll', outside, true);
		removeEventListener('resize', onclose);
		removeEventListener('blur', onclose);
	};
}
