// Which of an issue's other fields show, with no list of field names: Jira's own signals (only fields its edit screen
// has, so computed and internal ones like Rank, Votes, Development stay out) and how the project fills each field.
import { items, type Cat, type Item, type Prop } from './jira.ts';

/** A field of a project's issue type, from Jira's edit screen, with how its recent issues fill it. */
export type Field = {
	name: string;
	schema: { type?: string; items?: string };
	/** Share of the sample that has it filled. */
	fill: number;
	/** How many different values the sample has (counted up to 50). */
	distinct: number;
	/** The value, when every filled issue has the same one. */
	only?: string;
	/** Share filled among the sample's issues in each status category: a field is filled at a stage of the work. */
	stage?: Partial<Record<Cat, number>>;
};
/** What Jiro knows of a project's issue type: `n` issues sampled at `at`, `stages` of them in each status category. */
export type Meta = { at: number; n: number; stages?: Partial<Record<Cat, number>>; fields: Record<string, Field> };
export type Row = { id: string; name: string; items: Item[] };

/** A value's identity, to count different ones. */
export const sig = (it: Item[]) => it.map((i) => i.user?.id ?? i.key ?? i.at ?? i.text).join('|');

/** Each field's fill (overall and per status category) and spread over `raws`, issues searched with these fields and status. */
export function stats(raws: any[], fields: Record<string, Pick<Field, 'name' | 'schema'>>): Omit<Meta, 'at'> {
	const cat = (r: any): Cat => r.fields?.status?.statusCategory?.key ?? 'new';
	const stages: Partial<Record<Cat, number>> = {};
	for (const r of raws) stages[cat(r)] = (stages[cat(r)] ?? 0) + 1;
	const out: Record<string, Field> = {};
	for (const [id, f] of Object.entries(fields)) {
		const seen = new Set<string>();
		const filled: Partial<Record<Cat, number>> = {};
		for (const r of raws) {
			const it = items(r.fields?.[id], f.schema);
			if (!it.length) continue;
			filled[cat(r)] = (filled[cat(r)] ?? 0) + 1;
			if (seen.size < 50) seen.add(sig(it));
		}
		const total = Object.values(filled).reduce((a, b) => a + b, 0);
		const stage = Object.fromEntries(Object.entries(stages).map(([c, n]) => [c, (filled[c as Cat] ?? 0) / n]));
		out[id] = { ...f, fill: raws.length ? total / raws.length : 0, distinct: seen.size, only: seen.size === 1 ? [...seen][0] : undefined, stage };
	}
	return { n: raws.length, stages, fields: out };
}

// ponytail: fixed thresholds, picked on one real project (VN): tune when another project shows too much or too little
const SAMPLE = 10; // fewer issues than this and the stats say nothing
const MOST = 0.5; // filled on most issues at this stage, an empty field is worth showing empty
const ALL = 0.9; // filled this often with one value, it is the default, not information

/**
 * The issue's fields in two piles. Shown: filled with something that tells (not the one value every issue has), and
 * empty ones most of the project's issues at the same stage (`cat`) have filled. Under More: the rest. Shown ones go by how often the project fills them, so
 * they keep their places from issue to issue (filled before empty). `own`: what Jiro shows itself, by name and sig, so a
 * same-named field with the same value doesn't show twice. No meta yet: nothing, rather than flashing fields that then hide.
 */
export function arrange(props: Record<string, Prop> = {}, meta?: Meta, own: Record<string, string> = {}, cat?: Cat): { shown: Row[]; more: Row[] } {
	const shown: Array<Row & { fill: number }> = [];
	const more: Row[] = [];
	if (!meta) return { shown, more };
	const enough = meta.n >= SAMPLE;
	// a field under the same name with the same value as one already on screen (a custom "Labels" next to labels)
	const seen = new Set(Object.entries(own).map(([name, v]) => `${name}\n${v}`));
	for (const [id, f] of Object.entries(meta.fields)) {
		const row = { id, name: props[id]?.name ?? f.name, items: props[id]?.items ?? [], fill: f.fill };
		const twin = `${row.name}\n${sig(row.items)}`;
		if (seen.has(twin)) continue;
		seen.add(twin);
		// at the issue's stage when the sample has enough issues there: a new issue has no MR url yet, a done one does
		const usual = cat && (meta.stages?.[cat] ?? 0) >= SAMPLE ? (f.stage?.[cat] ?? 0) : f.fill;
		const tells = row.items.length ? !(enough && f.fill >= ALL && f.distinct <= 1 && sig(row.items) === f.only) : enough && usual >= MOST;
		(tells ? shown : more).push(row);
	}
	// filled first, then the empty invitations; each by how often the project fills it
	shown.sort((a, b) => Number(!a.items.length) - Number(!b.items.length) || b.fill - a.fill || a.name.localeCompare(b.name));
	more.sort((a, b) => Number(!a.items.length) - Number(!b.items.length) || a.name.localeCompare(b.name));
	return { shown, more };
}

/**
 * A changelog item not worth a line: a custom field the edit screen doesn't have (Rank, Development…) or whose value
 * is the same on every issue. Jiro's own fields (no customfield_ id) always tell. No meta yet: everything shows.
 */
export function quiet(id: string | undefined, meta?: Meta) {
	if (!meta || !id?.startsWith('customfield_')) return false;
	const f = meta.fields[id];
	return !f || (meta.n >= SAMPLE && f.fill >= ALL && f.distinct <= 1);
}
