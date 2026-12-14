// JIRO_DEMO=1: a made-up Jira Cloud and GitLab in the server's memory, so Jiro can be shown (recorded, screenshotted)
// with no real site's data. Login takes anything; the proxies answer from here. Writes change it until the server
// restarts. The content is demo-data.ts's.
// ponytail: one Jira for every visitor of the server, its JQL understood only as far as Jiro's own views write it;
// per-session copies (keyed by the cookie) if it is ever a public demo
import { json } from '@sveltejs/kit';
import { BOARDS, PEOPLE, PROJECTS, ROWS, screenshot, square, TEAMS, VERSIONS, WHITE, type MrKind, type ProjectKey, type Row, type Who } from './demo-data.ts';
import { inert } from './guard.ts';
import type { Session } from './session.ts';

export const DEMO: Session = { site: 'https://orbit-demo.atlassian.net', kind: 'cloud', email: 'kai@example.com', token: 'demo' };
const GITLAB = 'gitlab.example.com';

const TYPES = {
	Epic: { id: '1', name: 'Epic', hierarchyLevel: 1, iconUrl: square('#904ee2', `<path d="M9 3 5 9h3l-1 4 4-6H8z" fill="#fff"/>`) },
	Story: { id: '2', name: 'Story', hierarchyLevel: 0, iconUrl: square('#63ba3c', `<path d="M5 3h6v10l-3-2-3 2z" fill="#fff"/>`) },
	Task: { id: '3', name: 'Task', hierarchyLevel: 0, iconUrl: square('#4bade8', `<path d="m4.5 8.5 2.5 2.5 4.5-5" ${WHITE}/>`) },
	Bug: { id: '4', name: 'Bug', hierarchyLevel: 0, iconUrl: square('#e5493a', `<circle cx="8" cy="8" r="3.2" fill="#fff"/>`) },
	'Sub-task': { id: '5', name: 'Sub-task', hierarchyLevel: -1, subtask: true, iconUrl: square('#4bade8', `<rect x="4.5" y="4.5" width="7" height="7" rx="1" ${WHITE}/>`) }
};
type Type = keyof typeof TYPES;

const arrow = (fill: string, d: string) =>
	`data:image/svg+xml,${encodeURIComponent(`<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 16 16"><path d="${d}" fill="none" stroke="${fill}" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"/></svg>`)}`;
const PRIORITIES = {
	Highest: { id: '1', name: 'Highest', iconUrl: arrow('#e5493a', 'M3 8l5-4 5 4M3 12l5-4 5 4') },
	High: { id: '2', name: 'High', iconUrl: arrow('#f15c43', 'M3 10l5-4 5 4') },
	Medium: { id: '3', name: 'Medium', iconUrl: arrow('#ffab00', 'M3 6h10M3 10h10') },
	Low: { id: '4', name: 'Low', iconUrl: arrow('#2684ff', 'M3 6l5 4 5-4') }
};

const STATUSES = {
	todo: { id: '1', name: 'To Do', statusCategory: { key: 'new' } },
	progress: { id: '3', name: 'In Progress', statusCategory: { key: 'indeterminate' } },
	review: { id: '4', name: 'In Review', statusCategory: { key: 'indeterminate' } },
	done: { id: '5', name: 'Done', statusCategory: { key: 'done' } }
};

const now = Date.now();
const DAY = 86400_000;
const at = (days: number) => new Date(now + days * DAY).toISOString().replace('Z', '+0000');
const day = (days: number) => at(days).slice(0, 10);

const SPRINT = { id: 42, name: 'Orbit Sprint 14', state: 'active', boardId: 1, startDate: at(-6), endDate: at(8), goal: 'Offline mode in beta' };
const versions: Record<string, Array<{ id: string; name: string; released: boolean; startDate: string; releaseDate: string }>> = Object.fromEntries(Object.entries(VERSIONS).map(([p, vs]) => [p, vs.map((v) => ({ ...v, startDate: day(v.startDate), releaseDate: day(v.releaseDate) }))]));
const version = (id: string) => Object.values(versions).flat().find((v) => v.id === id)!;

// custom fields, as a Cloud site names them
const CF = { points: 'customfield_10016', sprint: 'customfield_10020', team: 'customfield_10001', start: 'customfield_10015', reviewer: 'customfield_10030', mr: 'customfield_10040' };
const FIELDS = [
	{ id: CF.points, name: 'Story Points', custom: true, schema: { type: 'number' } },
	{ id: CF.sprint, name: 'Sprint', custom: true, schema: { type: 'array', items: 'json', custom: 'com.pyxis.greenhopper.jira:gh-sprint' } },
	{ id: CF.team, name: 'Team', custom: true, schema: { type: 'team' } },
	{ id: CF.start, name: 'Start date', custom: true, schema: { type: 'date' } },
	{ id: CF.reviewer, name: 'Reviewer', custom: true, schema: { type: 'user' } },
	{ id: CF.mr, name: 'MR', custom: true, schema: { type: 'string' } }
];
const SYSTEM: Record<string, { name: string; schema: Record<string, string>; allowedValues?: unknown[] }> = {
	summary: { name: 'Summary', schema: { type: 'string' } },
	assignee: { name: 'Assignee', schema: { type: 'user' } },
	priority: { name: 'Priority', schema: { type: 'priority' }, allowedValues: Object.values(PRIORITIES) },
	labels: { name: 'Labels', schema: { type: 'array', items: 'string' } },
	duedate: { name: 'Due date', schema: { type: 'date' } },
	fixVersions: { name: 'Fix versions', schema: { type: 'array', items: 'version' } },
	description: { name: 'Description', schema: { type: 'string' } }
};

// ADF: paragraphs, and "- " lines as a bullet list
const text = (t: string) => ({ type: 'text', text: t });
function adf(src: string) {
	const content = src.split('\n\n').map((block) => {
		const lines = block.split('\n');
		if (lines.every((l) => l.startsWith('- ')))
			return { type: 'bulletList', content: lines.map((l) => ({ type: 'listItem', content: [{ type: 'paragraph', content: [text(l.slice(2))] }] })) };
		return { type: 'paragraph', content: [text(block)] };
	});
	return { type: 'doc', version: 1, content };
}

/** The MRs, by `<repo>!<iid>`: what each is, for which issue. */
const MRS = new Map<string, { kind: MrKind; title: string; created: string; iid: number; repo: string; author: Who }>();
/** Attachments' pictures, by attachment id: an accent colour and a seed for screenshot(). */
const SHOTS = new Map<string, [string, number]>();
const ACCENTS = ['#4c6ef5', '#12b886', '#f76707', '#7048e8', '#e64980'];

const ref = (i: any) => ({ id: i.id, key: i.key, fields: { summary: i.fields.summary, status: i.fields.status, issuetype: i.fields.issuetype, priority: i.fields.priority } });
const REPORTERS: Who[] = ['mira', 'leo', 'me', 'sana', 'priya', 'noah', 'elena', 'ben'];

function build(r: Row, n: number) {
	const updated = at(-r.ago);
	const project = PROJECTS[r.key.split('-')[0] as ProjectKey];
	const author = r.who ?? 'me';
	let mr: string | null = null;
	if (r.mr) {
		const iid = 300 + n * 7;
		MRS.set(`${project.repo}!${iid}`, { kind: r.mr, title: `${r.key}: ${r.summary}`, created: at(-r.ago - 1), iid, repo: project.repo, author });
		mr = `https://${GITLAB}/${project.repo}/-/merge_requests/${iid}`;
	}
	const attachment = (r.shots ?? []).map((filename, a) => {
		const id = `${20000 + n}${a}`;
		SHOTS.set(id, [ACCENTS[(n + a) % ACCENTS.length], n * 3 + a]);
		return { id, filename, mimeType: 'image/svg+xml', size: 48_000 + n * 911, created: at(-r.ago - 0.5), author: PEOPLE[author] };
	});
	return {
		id: String(20000 + n),
		key: r.key,
		fields: {
			summary: r.summary,
			status: STATUSES[r.status],
			issuetype: TYPES[r.type],
			priority: PRIORITIES[r.priority ?? 'Medium'],
			assignee: r.who && PEOPLE[r.who],
			reporter: PEOPLE[r.reporter ?? REPORTERS[n % REPORTERS.length]],
			project: { id: project.id, key: project.key, name: project.name, avatarUrls: project.avatarUrls },
			labels: r.labels ?? [],
			created: at(-r.ago - 3 - (n % 9)),
			updated,
			statuscategorychangedate: updated,
			duedate: r.due === undefined ? null : day(r.due),
			resolution: r.status === 'done' ? { id: '1', name: 'Done' } : null,
			resolutiondate: r.status === 'done' ? updated : null,
			description: adf(r.text ?? `${r.summary}.\n\n- Works on desktop and on a phone\n- Covered by an end-to-end test`) as unknown,
			comment: { comments: (r.comments ?? []).map(([who, body, ago], c) => ({ id: `${r.key}-c${c}`, author: PEOPLE[who], body: adf(body) as unknown, created: at(-ago), updated: at(-ago) })) },
			attachment,
			subtasks: [] as unknown[],
			issuelinks: [] as unknown[],
			timetracking: {} as Record<string, number>,
			watches: { isWatching: r.who === 'me' || r.reviewer === 'me', watchCount: 2 + (n % 4) },
			fixVersions: r.version ? [{ id: r.version, name: version(r.version).name, released: version(r.version).released }] : [],
			parent: undefined as unknown,
			[CF.points]: r.points ?? null,
			[CF.sprint]: r.sprint ? [SPRINT] : null,
			[CF.team]: r.team === undefined ? null : TEAMS[r.team],
			[CF.start]: r.start === undefined ? null : day(r.start),
			[CF.reviewer]: r.reviewer ? PEOPLE[r.reviewer] : null,
			[CF.mr]: mr
		},
		// others' changes: Inbox has them
		changelog: { histories: r.who && r.who !== 'me' ? [{ id: `${r.key}-h`, author: PEOPLE[r.who], created: updated, items: [{ field: 'status', fieldId: 'status', fromString: 'To Do', toString: STATUSES[r.status].name }] }] : [] }
	};
}

type Issue = ReturnType<typeof build>;
const issues: Issue[] = ROWS.map(build);
const find = (key: string) => issues.find((i) => i.key === key);
for (const [n, r] of ROWS.entries()) {
	if (!r.parent) continue;
	const p = find(r.parent)!;
	issues[n].fields.parent = ref(p);
	if (r.type === 'Sub-task') p.fields.subtasks.push(ref(issues[n]));
}
// a blocker, both ways, as Jira keeps one
const BLOCKS = { id: '1', name: 'Blocks', outward: 'blocks', inward: 'is blocked by' };
const link = (a: Issue, b: Issue, id = `l${Date.now()}`) => {
	a.fields.issuelinks.push({ id, type: BLOCKS, outwardIssue: ref(b) });
	b.fields.issuelinks.push({ id, type: BLOCKS, inwardIssue: ref(a) });
};
link(find('ORB-14')!, find('ORB-12')!, 'l1');
link(find('PLS-5')!, find('PLS-4')!, 'l2');
link(find('PLS-17')!, find('HLX-4')!, 'l3');
link(find('HLX-7')!, find('HLX-4')!, 'l4');

const filters = [
	...BOARDS.map((b) => ({ id: String(200 + b.id), name: `${b.name} filter`, jql: `project = ${b.project} ORDER BY Rank ASC`, favourite: false })),
	{ id: '210', name: 'Bugs to fix', jql: 'type = Bug AND resolution = Unresolved ORDER BY priority DESC', favourite: true },
	{ id: '211', name: 'Waiting for my review', jql: 'status = "In Review" AND resolution = Unresolved ORDER BY updated DESC', favourite: true }
];
const COLUMNS = [
	{ name: 'To Do', statuses: [{ id: '1' }] },
	{ name: 'In Progress', statuses: [{ id: '3' }] },
	{ name: 'In Review', statuses: [{ id: '4' }] },
	{ name: 'Done', statuses: [{ id: '5' }] }
];

// JQL, as far as Jiro's views, boards, releases and Search write it: each clause is a test, joined by AND, OR, NOT and
// parentheses; a clause not known here passes
const CLAUSE = /(\w+(?:\[\d+\])?)\s*(\bnot\s+in\b|\bin\b|\bis\s+not\b|\bis\b|!=|>=|<=|=|>|<|~)\s*("[^"]*"|\([^()]*\)|\w+\(\)|[\w.\-]+)/gi;
const values = (v: string) => (v.startsWith('(') ? v.slice(1, -1).split(',') : [v]).map((x) => x.trim().replace(/^"|"$/g, '').toLowerCase());
const userIs = (u: { accountId: string } | null, v: string[]) => v.some((x) => (x === 'currentuser()' ? u?.accountId === PEOPLE.me.accountId : x === 'empty' ? !u : u?.accountId.toLowerCase() === x));
const since = (v: string) => (/^-\d+[dw]$/.test(v) ? now - parseInt(v.slice(1)) * (v.endsWith('w') ? 7 : 1) * DAY : Date.parse(v));

function test(i: Issue, field: string, op: string, raw: string): boolean {
	const v = values(raw);
	const f = i.fields;
	const names = (xs: Array<string | undefined>) => xs.some((x) => x !== undefined && v.includes(x.toLowerCase()));
	const neg = /not|!=/.test(op);
	let yes: boolean;
	switch (field.toLowerCase()) {
		case 'assignee':
			yes = userIs(f.assignee, v);
			break;
		case 'reporter':
			yes = userIs(f.reporter, v);
			break;
		case 'watcher':
			yes = f.watches.isWatching;
			break;
		case 'resolution':
			yes = v.includes('unresolved') || v.includes('empty') ? !f.resolution : names([f.resolution?.name]);
			break;
		case 'statuscategory':
			yes = names([f.status.statusCategory.key === 'done' ? 'done' : f.status.statusCategory.key === 'new' ? 'to do' : 'in progress']);
			break;
		case 'status':
			yes = names([f.status.name, f.status.id]);
			break;
		case 'project':
			yes = names([f.project.key, f.project.name, f.project.id]);
			break;
		case 'key':
		case 'issuekey':
			yes = names([i.key]);
			break;
		case 'parent':
			yes = names([(f.parent as Issue | undefined)?.key]);
			break;
		case 'type':
		case 'issuetype':
			yes = names([f.issuetype.name]);
			break;
		case 'priority':
			yes = names([f.priority.name]);
			break;
		case 'labels':
			yes = v.includes('empty') ? !f.labels.length : f.labels.some((l) => v.includes(l.toLowerCase()));
			break;
		case 'fixversion':
			yes = f.fixVersions.some((x) => names([x.id, x.name]));
			break;
		case 'sprint':
			yes = !!f[CF.sprint];
			break;
		case 'text':
		case 'summary':
			yes = f.summary.toLowerCase().includes(v[0].replace(/\*$/, '')) || i.key.toLowerCase() === v[0];
			break;
		case 'updated':
		case 'created':
		case 'duedate': {
			const t = Date.parse((field.toLowerCase() === 'duedate' ? f.duedate : f[field.toLowerCase() as 'updated' | 'created']) ?? '');
			if (Number.isNaN(t)) return false;
			const d = since(raw.replace(/"/g, ''));
			return op.startsWith('>') ? t >= d : op.startsWith('<') ? t <= d : t === d;
		}
		default:
			return true;
	}
	return neg ? !yes : yes;
}

function matcher(jql: string): (i: Issue) => boolean {
	const tests: Array<[string, string, string]> = [];
	const where = jql.replace(/\border\s+by\b.*$/is, '').replace(CLAUSE, (_, f, op, v) => ` #${tests.push([f, op.toLowerCase().replace(/\s+/g, ' '), v]) - 1} `);
	const tokens = where.match(/#\d+|\(|\)|\band\b|\bor\b|\bnot\b/gi) ?? [];
	return (i) => {
		let at = 0;
		const or = (): boolean => {
			let v = and();
			while (tokens[at]?.toLowerCase() === 'or') at++, (v = and() || v);
			return v;
		};
		const and = (): boolean => {
			let v = not();
			while (tokens[at] && /^(and|#|\(|not)/i.test(tokens[at])) {
				if (tokens[at].toLowerCase() === 'and') at++;
				v = not() && v;
			}
			return v;
		};
		const not = (): boolean => {
			const t = tokens[at++];
			if (t?.toLowerCase() === 'not') return !not();
			if (t === '(') {
				const v = or();
				at++;
				return v;
			}
			return t?.startsWith('#') ? test(i, ...tests[Number(t.slice(1))]) : true;
		};
		return tokens.length ? or() : true;
	};
}

function ordered(jql: string, found: Issue[]) {
	const by = jql.match(/\border\s+by\s+(\w+)(?:\s+(asc|desc))?/i);
	if (!by || by[1].toLowerCase() === 'rank') return by?.[2]?.toLowerCase() === 'desc' ? found.reverse() : found;
	const key = by[1].toLowerCase();
	const rank = (i: Issue) => (key === 'priority' ? -Number(i.fields.priority.id) : key === 'created' ? i.fields.created : i.fields.updated);
	const dir = by[2]?.toLowerCase() === 'asc' ? 1 : -1;
	return found.sort((a, b) => (rank(a) > rank(b) ? dir : rank(a) < rank(b) ? -dir : 0));
}

const userOf = (v: any) => (v ? (Object.values(PEOPLE).find((p) => p.accountId === v.accountId) ?? null) : null);
const touch = (i: Issue) => (i.fields.updated = new Date().toISOString().replace('Z', '+0000'));

/** The answer to `method` on `path` (after /rest/), as Jira Cloud gives it. */
export async function answer(method: string, path: string, url: URL, request: Request): Promise<Response> {
	const body: any = method === 'GET' ? null : await request.json().catch(() => ({}));

	if (/^api\/[23]\/search(\/jql)?$/.test(path)) {
		const jql: string = body?.jql ?? url.searchParams.get('jql') ?? '';
		const found = ordered(jql, issues.filter(matcher(jql)));
		const max = body?.maxResults ?? 100;
		return json({ issues: found.slice(0, max), isLast: true, total: found.length });
	}

	const one = path.match(/^api\/[23]\/issue\/([A-Z]+-\d+)(\/[a-z]+)?(\/[^/]+)?$/);
	const i = one ? find(one[1]) : undefined;
	if (one && !i) return json({ errorMessages: ['Issue does not exist or you do not have permission to see it.'] }, { status: 404 });

	if (method === 'GET') {
		if (i && !one![2]) {
			const expand = url.searchParams.get('expand') ?? '';
			const { changelog, ...raw } = i;
			const names = Object.fromEntries([...Object.entries(SYSTEM).map(([id, f]) => [id, f.name]), ...FIELDS.map((f) => [f.id, f.name])]);
			const schema = Object.fromEntries([...Object.entries(SYSTEM).map(([id, f]) => [id, f.schema]), ...FIELDS.map((f) => [f.id, f.schema])]);
			return json({
				...raw,
				...(expand.includes('names') && { names, schema }),
				...(expand.includes('changelog') && { changelog }),
				...(expand.includes('transitions') && { transitions: Object.values(STATUSES).map((s) => ({ id: s.id, name: s.name, to: s })) })
			});
		}
		if (i && one![2] === '/editmeta') return json({ fields: { ...SYSTEM, ...Object.fromEntries(FIELDS.filter((f) => f.id !== CF.sprint).map((f) => [f.id, f])) } });
		if (i && one![2] === '/transitions') return json({ transitions: Object.values(STATUSES).map((s) => ({ id: s.id, name: s.name, to: s, fields: {} })) });
		if (path === 'api/2/myself' || path === 'api/3/myself') return json(PEOPLE.me);
		if (path === 'api/2/field') return json(FIELDS);
		if (path === 'api/2/project') return json(Object.values(PROJECTS).map(({ repo: _, ...p }) => p));
		if (path === 'api/2/issuetype') return json(Object.values(TYPES));
		if (path === 'api/2/status') return json(Object.values(STATUSES));
		if (path === 'api/2/priority') return json(Object.values(PRIORITIES));
		if (path === 'api/2/issueLinkType') return json({ issueLinkTypes: [BLOCKS] });
		if (path === 'api/2/filter/favourite') return json(filters.filter((f) => f.favourite));
		if (path === 'api/2/filter/search') return json({ values: filters.filter((f) => f.name.toLowerCase().includes((url.searchParams.get('filterName') ?? '').toLowerCase())) });
		const filter = path.match(/^api\/2\/filter\/(\d+)$/)?.[1];
		if (filter) return json(filters.find((f) => f.id === filter) ?? {});
		const versions_ = path.match(/^api\/2\/project\/([A-Z]+)\/versions$/)?.[1];
		if (versions_) return json(versions[versions_] ?? []);
		if (/user\/search$/.test(path)) {
			const q = (url.searchParams.get('query') ?? url.searchParams.get('username') ?? '').toLowerCase();
			return json(Object.values(PEOPLE).filter((p) => p.displayName.toLowerCase().includes(q)));
		}
		if (path === 'api/2/jql/autocompletedata/suggestions') {
			const name = url.searchParams.get('fieldName') ?? '';
			const q = (url.searchParams.get('fieldValue') ?? '').toLowerCase();
			const all = name.includes(CF.team.slice(12)) ? TEAMS.map((t) => ({ value: t.id, displayName: t.name })) : [{ value: String(SPRINT.id), displayName: SPRINT.name }];
			return json({ results: all.filter((r) => r.displayName.toLowerCase().includes(q)) });
		}
		if (path === 'agile/1.0/board') {
			const p = url.searchParams.get('projectKeyOrId');
			return json({ values: BOARDS.filter((b) => b.project === p).map((b) => ({ id: b.id, name: b.name, type: b.type, favourite: b.favourite, location: { avatarURI: PROJECTS[b.project].avatarUrls['32x32'] } })) });
		}
		const board = path.match(/^agile\/1\.0\/board\/(\d+)\/configuration$/)?.[1];
		if (board) return json({ filter: { id: String(200 + Number(board)) }, columnConfig: { columns: COLUMNS }, subQuery: { query: '' } });
		if (/createmeta\/[A-Z]+\/issuetypes$/.test(path)) return json({ issueTypes: Object.values(TYPES) });
		if (/createmeta\/[A-Z]+\/issuetypes\/\d+$/.test(path))
			return json({ fields: ['summary', 'assignee', 'priority', 'labels', 'duedate'].map((id) => ({ fieldId: id, ...SYSTEM[id], required: id === 'summary' })) });
		// the attachments' pictures: made-up screenshots
		const shot = SHOTS.get(path.match(/^api\/[23]\/attachment\/(?:thumbnail|content)\/(\w+)$/)?.[1] ?? '');
		if (shot) return new Response(screenshot(shot[1], shot[0]), { headers: { 'Content-Type': 'image/svg+xml', 'Cache-Control': 'private, max-age=86400', ...inert('image/svg+xml') } });
		// pinned fields: none here
		return json({ errorMessages: ['Not in the demo'] }, { status: 404 });
	}

	// writes
	if (path === 'agile/1.0/issue/rank') {
		const moved = find(body.issues[0])!;
		issues.splice(issues.indexOf(moved), 1);
		const other = issues.findIndex((x) => x.key === (body.rankBeforeIssue ?? body.rankAfterIssue));
		issues.splice(body.rankBeforeIssue ? other : other + 1, 0, moved);
		touch(moved);
		return new Response(null, { status: 204 });
	}
	if (/^api\/[23]\/issue$/.test(path)) {
		const f = body.fields ?? {};
		const project = PROJECTS[f.project?.key as ProjectKey] ?? PROJECTS.ORB;
		const n = Math.max(...issues.filter((x) => x.fields.project.key === project.key).map((x) => Number(x.key.split('-')[1]))) + 1;
		const type = (Object.keys(TYPES) as Type[]).find((t) => TYPES[t].id === f.issuetype?.id) ?? 'Task';
		const made = build({ key: `${project.key}-${n}`, type, summary: f.summary ?? 'Untitled', status: 'todo', who: null, ago: 0 }, issues.length);
		made.fields.description = f.description ?? null;
		made.fields.assignee = userOf(f.assignee);
		made.fields.labels = f.labels ?? [];
		if (f.priority) made.fields.priority = Object.values(PRIORITIES).find((p) => p.id === f.priority.id) ?? made.fields.priority;
		made.fields.reporter = PEOPLE.me;
		made.fields.comment.comments = [];
		made.changelog.histories = [];
		const parent = f.parent && find(f.parent.key);
		if (parent) {
			made.fields.parent = ref(parent);
			if (type === 'Sub-task') parent.fields.subtasks.push(ref(made));
		}
		issues.unshift(made);
		return json({ id: made.id, key: made.key }, { status: 201 });
	}
	if (path === 'api/2/issueLink') {
		link(find(body.inwardIssue.key)!, find(body.outwardIssue.key)!);
		return json({}, { status: 201 });
	}
	if (path.startsWith('api/2/issueLink/')) {
		const id = path.split('/').at(-1);
		for (const x of issues) x.fields.issuelinks = x.fields.issuelinks.filter((l: any) => l.id !== id);
		return new Response(null, { status: 204 });
	}
	if (path === 'api/2/filter') {
		const f = { id: String(300 + filters.length), name: body.name, jql: body.jql, favourite: !!body.favourite };
		filters.push(f);
		return json(f);
	}
	const fav = path.match(/^api\/2\/filter\/(\d+)\/favourite$/)?.[1];
	if (fav) {
		const f = filters.find((x) => x.id === fav);
		if (f) f.favourite = method === 'PUT';
		return json(f ?? {});
	}
	if (i) {
		touch(i);
		const [, , sub, id] = one!;
		if (sub === '/transitions') {
			const to = Object.values(STATUSES).find((s) => s.id === body.transition.id)!;
			i.fields.status = to;
			i.fields.resolution = to.statusCategory.key === 'done' ? { id: '1', name: 'Done' } : null;
			i.fields.resolutiondate = to.statusCategory.key === 'done' ? i.fields.updated : null;
			i.fields.statuscategorychangedate = i.fields.updated;
			return new Response(null, { status: 204 });
		}
		if (sub === '/comment') {
			const all = i.fields.comment.comments;
			if (!id) {
				const c = { id: `${i.key}-c${Date.now()}`, author: PEOPLE.me, body: body.body, created: i.fields.updated, updated: i.fields.updated };
				all.push(c);
				return json(c, { status: 201 });
			}
			const c = all.find((x) => x.id === decodeURIComponent(id.slice(1)));
			if (method === 'DELETE') i.fields.comment.comments = all.filter((x) => x !== c);
			else if (c) (c.body = body.body), (c.updated = i.fields.updated);
			return method === 'DELETE' ? new Response(null, { status: 204 }) : json(c ?? {});
		}
		if (sub === '/watchers') {
			i.fields.watches = { isWatching: method === 'POST', watchCount: i.fields.watches.watchCount + (method === 'POST' ? 1 : -1) };
			return new Response(null, { status: 204 });
		}
		if (sub === '/worklog') {
			const t = i.fields.timetracking;
			t.timeSpentSeconds = (t.timeSpentSeconds ?? 0) + (body.timeSpentSeconds ?? 0);
			return json({}, { status: 201 });
		}
		if (method === 'PUT' && !sub) {
			const f = body.fields ?? {};
			for (const [k, v] of Object.entries<any>(f)) {
				if (k === 'assignee' || k === CF.reviewer) (i.fields as any)[k] = userOf(v);
				else if (k === 'priority') i.fields.priority = Object.values(PRIORITIES).find((p) => p.id === v?.id) ?? i.fields.priority;
				else if (k === 'fixVersions') i.fields.fixVersions = (v ?? []).map((x: any) => ({ id: x.id, name: version(x.id).name, released: version(x.id).released }));
				else if (k === CF.team) (i.fields as any)[k] = TEAMS.find((t) => t.id === v?.id || t.id === v) ?? null;
				else (i.fields as any)[k] = v;
			}
			for (const op of Object.entries<any[]>(body.update ?? {}))
				if (op[0] === 'labels') for (const o of op[1]) i.fields.labels = o.add ? [...i.fields.labels, o.add] : i.fields.labels.filter((l) => l !== o.remove);
			return new Response(null, { status: 204 });
		}
	}
	// attachments and the rest: taken, kept nowhere
	return json({});
}


// pipelines still running when first asked about: they pass a minute later (Inbox gets a line for it)
const asked = new Map<string, number>();

/** The answer to a GET of GitLab's API (`path` after the host), for the MRs the issues link to. */
export function gitlab(path: string): Response {
	const m = path.match(/^api\/v4\/projects\/([^/]+)\/(?:merge_requests\/(\d+)|pipelines\/(\d+)\/jobs)$/);
	const repo = m && decodeURIComponent(m[1]);
	if (m?.[3]) return json([{ name: ['e2e: chromium', 'unit tests', 'lint'][Number(m[3]) % 3], web_url: `https://${GITLAB}/${repo}/-/jobs/${m[3]}1` }]);
	const mr = m?.[2] ? MRS.get(`${repo}!${m[2]}`) : undefined;
	if (!mr) return json({ message: '404 Not found' }, { status: 404 });
	const id = `${mr.repo}!${mr.iid}`;
	if (!asked.has(id)) asked.set(id, Date.now());
	const status = { running: Date.now() - asked.get(id)! > 60_000 ? 'success' : 'running', passed: 'success', failed: 'failed', merged: 'success', draft: 'pending' }[mr.kind];
	const pipeline = { id: mr.iid * 10, project_id: 7, status, web_url: `https://${GITLAB}/${mr.repo}/-/pipelines/${mr.iid * 10}` };
	return json({
		state: mr.kind === 'merged' ? 'merged' : 'opened',
		title: mr.kind === 'draft' ? `Draft: ${mr.title}` : mr.title,
		draft: mr.kind === 'draft',
		references: { full: id },
		created_at: mr.created,
		merged_at: mr.kind === 'merged' ? mr.created : null,
		changes_count: String(2 + (mr.iid % 17)),
		author: { name: PEOPLE[mr.author].displayName },
		head_pipeline: pipeline
	});
}
