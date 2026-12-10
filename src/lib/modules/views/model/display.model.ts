// What a view shows, per view and remembered in this browser: whose issues and which statuses, types and labels
// (Filter), and list or board, grouping, order and the properties a row shows (Display).
import type { WritableAtom } from 'nanostores';
import { and, type Issue } from '#lib/shared/jira/api.ts';
import { UNASSIGNED } from '#lib/shared/helpers/people.ts';
import { kept } from '#lib/shared/helpers/ui.ts';
import type { Grouping, Ordering } from '#lib/modules/issue/model/grouping.ts';

/** `mrs`: the issue's merge requests and their pipelines; on by default but on a phone, apart from `show` so a saved choice keeps it. */
export type Mode = 'list' | 'board' | 'insights';
export type Display = { mode?: Mode; group?: Grouping; order?: Ordering; show?: string[]; mrs?: boolean };
/** The properties a row or card can show. */
export const PROPS = ['priority', 'key', 'type', 'labels', 'status', 'assignee', 'updated'] as const;

/** Whose issues each view shows (account ids, or UNASSIGNED); a view with none here shows its default. Empty: everyone. */
export const chosenPeople = kept<Record<string, string[]>>('people', {});
/** The rest of Filter, per view: `s:<status>`, `t:<type>`, `l:<label>`. */
export const chosenFacets = kept<Record<string, string[]>>('facets', {});
export const displays = kept<Record<string, Display>>('display', {});
/** The list/board choice from when it lived on its own. */
export const oldModes = kept<Record<string, 'list' | 'board'>>('modes', {}).get();

const save = <T>(store: WritableAtom<Record<string, T>>, view: string, value: T) => store.set({ ...store.get(), [view]: value });

export const choose = (view: string, ids: string[]) => save(chosenPeople, view, ids);
export const setFacets = (view: string, facets: string[]) => save(chosenFacets, view, facets);
export const setDisplay = (view: string, d: Display) => save(displays, view, { ...displays.get()[view], ...d });

/** The properties a display shows: its own choice, else all but the type and the status's name (its icon says it),
 *  and on a phone the key too: the title needs the room. Plus `mrs`, when on. */
// ponytail: the phone is checked when the display is read, not on a width change; a reactive media store if that matters
export const shownProps = (d: Display): string[] => {
	const phone = globalThis.matchMedia?.('(max-width: 767px)').matches;
	const props = d.show ?? PROPS.filter((p) => p !== 'type' && p !== 'status' && !(phone && p === 'key'));
	return (d.mrs ?? !phone) ? [...props, 'mrs'] : props;
};

const facetsOf = (i: Issue) => [`s:${i.status.name}`, `t:${i.type}`, ...i.labels.map((l) => `l:${l}`), ...(i.team ? [`m:${i.team}`] : [])];

/** Whether the issue passes the facets: any of a kind, all kinds. */
export function matches(facets: string[], i: Issue) {
	const has = new Set(facetsOf(i));
	return ['s:', 't:', 'l:', 'm:'].every((k) => !facets.some((f) => f.startsWith(k)) || facets.some((f) => f.startsWith(k) && has.has(f)));
}

const quote = (s: string) => `"${s.replace(/["\\]/g, '\\$&')}"`;

/**
 * `jql` narrowed by Filter's people and facets, so a Jira filter saved from it lists what the view shows here.
 * ponytail: not its teams: a facet has a team's name, the JQL wants its id; map them by `choices` if saved filters need it.
 */
export function withFilter(jql: string, people: string[], facets: string[]) {
	const any = (field: string, values: string[]) => values.length && `${field} in (${values.map(quote).join(', ')})`;
	const ids = people.filter((p) => p !== UNASSIGNED);
	const who = [any('assignee', ids), people.includes(UNASSIGNED) && 'assignee is EMPTY'].filter(Boolean);
	const of = (k: string) => facets.filter((f) => f.startsWith(k)).map((f) => f.slice(2));
	const parts = [who.length > 1 ? `(${who.join(' OR ')})` : who[0], any('status', of('s:')), any('issuetype', of('t:')), any('labels', of('l:'))].filter(Boolean);
	return parts.length ? and(jql, parts.join(' AND ')) : jql;
}
