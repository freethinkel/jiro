// The made-up Jira's content (demo.ts serves it): people with drawn avatars, three projects, their issues, merge requests.

const svg = (w: number, h: number, body: string) => `data:image/svg+xml,${encodeURIComponent(`<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${w} ${h}">${body}</svg>`)}`;

/** A flat drawn portrait: background, shoulders, head, hair of a style, eyes and a smile. */
function face(bg: string, skin: string, hair: string, style: 'short' | 'long' | 'bun' | 'curly' | 'buzz' | 'bob', shirt: string) {
	const back = {
		long: `<path d="M16 30c0-12 7-19 16-19s16 7 16 19v20H16z" fill="${hair}"/>`,
		bob: `<path d="M17 30c0-11 7-18 15-18s15 7 15 18v10H17z" fill="${hair}"/>`,
		bun: `<circle cx="32" cy="11" r="7" fill="${hair}"/>`,
		curly: '',
		short: '',
		buzz: ''
	}[style];
	const top = {
		short: `<path d="M18 28c0-10 6-15 14-15s14 5 14 15c-3-5-8-7-14-7s-11 2-14 7z" fill="${hair}"/>`,
		long: `<path d="M18 29c0-10 6-16 14-16s14 6 14 16c-5-6-9-8-14-8s-9 2-14 8z" fill="${hair}"/>`,
		bob: `<path d="M18 29c0-10 6-16 14-16s14 6 14 16c-6-3-10-9-14-9s-8 6-14 9z" fill="${hair}"/>`,
		bun: `<path d="M18 28c0-9 6-14 14-14s14 5 14 14c-4-5-8-6-14-6s-10 1-14 6z" fill="${hair}"/>`,
		curly: [[20, 22], [25, 16], [32, 14], [39, 16], [44, 22], [46, 28], [18, 28]].map(([x, y]) => `<circle cx="${x}" cy="${y}" r="5.5" fill="${hair}"/>`).join(''),
		buzz: `<path d="M18.5 27c0-8 6-13 13.5-13s13.5 5 13.5 13c-4-3-8-4-13.5-4s-9.5 1-13.5 4z" fill="${hair}" opacity=".85"/>`
	}[style];
	return svg(
		64,
		64,
		`<rect width="64" height="64" fill="${bg}"/>${back}<path d="M10 64c0-12 10-19 22-19s22 7 22 19z" fill="${shirt}"/><rect x="27" y="38" width="10" height="10" rx="3" fill="${skin}"/><circle cx="32" cy="29" r="14" fill="${skin}"/>${top}<circle cx="27" cy="30" r="1.7" fill="#2b2b33"/><circle cx="37" cy="30" r="1.7" fill="#2b2b33"/><path d="M28 36q4 3 8 0" fill="none" stroke="#2b2b33" stroke-width="1.6" stroke-linecap="round"/>`
	);
}

const person = (accountId: string, displayName: string, avatar: string) => ({
	accountId,
	displayName,
	accountType: 'atlassian',
	active: true,
	avatarUrls: { '48x48': avatar, '32x32': avatar, '24x24': avatar, '16x16': avatar }
});

export const PEOPLE = {
	me: person('kai', 'Kai Lindqvist', face('#c7d7fe', '#f2c9a8', '#6b4a2b', 'short', '#4c5fd5')),
	mira: person('mira', 'Mira Okafor', face('#fde2c8', '#8d5a3b', '#1f1a17', 'curly', '#e8590c')),
	leo: person('leo', 'Leo Brandt', face('#d3f0dc', '#f0c4a0', '#d9a441', 'short', '#2b8a3e')),
	sana: person('sana', 'Sana Iqbal', face('#f8d4e4', '#c98e69', '#2a1d1a', 'long', '#a61e4d')),
	tomas: person('tomas', 'Tomás Rivera', face('#fff1bf', '#d6a27c', '#3b2a20', 'buzz', '#1971c2')),
	yuki: person('yuki', 'Yuki Tanaka', face('#e5dbff', '#f3d2b5', '#161616', 'bob', '#7048e8')),
	noah: person('noah', 'Noah Fischer', face('#d0ebff', '#f5cfb0', '#a0522d', 'curly', '#495057')),
	priya: person('priya', 'Priya Raman', face('#ffe3e3', '#b07a58', '#20120c', 'bun', '#0c8599')),
	elena: person('elena', 'Elena Petrova', face('#e6fcf5', '#f6d5bd', '#c77d3a', 'long', '#5c940d')),
	ben: person('ben', 'Ben Adeyemi', face('#fff4e6', '#6f4630', '#151010', 'buzz', '#d6336c'))
};
export type Who = keyof typeof PEOPLE;

const square = (fill: string, glyph: string) => svg(16, 16, `<rect width="16" height="16" rx="3" fill="${fill}"/>${glyph}`);
export const WHITE = 'fill="none" stroke="#fff" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"';
export { square };

export const PROJECTS = {
	ORB: { id: '100', key: 'ORB', name: 'Orbit web', avatarUrls: { '32x32': square('#0c66e4', `<circle cx="8" cy="8" r="3" ${WHITE}/>`), '48x48': square('#0c66e4', `<circle cx="8" cy="8" r="3" ${WHITE}/>`) }, repo: 'orbit/web' },
	PLS: { id: '101', key: 'PLS', name: 'Pulse API', avatarUrls: { '32x32': square('#1f845a', `<path d="M3 8h2.5l1.5-3 2 6 1.5-3H13" ${WHITE}/>`), '48x48': square('#1f845a', `<path d="M3 8h2.5l1.5-3 2 6 1.5-3H13" ${WHITE}/>`) }, repo: 'orbit/pulse' },
	HLX: { id: '102', key: 'HLX', name: 'Helix mobile', avatarUrls: { '32x32': square('#e2483d', `<rect x="5.5" y="3" width="5" height="10" rx="1.2" ${WHITE}/>`), '48x48': square('#e2483d', `<rect x="5.5" y="3" width="5" height="10" rx="1.2" ${WHITE}/>`) }, repo: 'orbit/helix' }
};
export type ProjectKey = keyof typeof PROJECTS;

const team = (id: string, name: string, fill: string) => ({ id, name, title: name, avatarUrl: svg(16, 16, `<circle cx="8" cy="8" r="8" fill="${fill}"/><text x="8" y="11.5" font-family="system-ui,sans-serif" font-size="9" font-weight="700" fill="#fff" text-anchor="middle">${name[0]}</text>`) });
export const TEAMS = [team('t-web', 'Web', '#4c6ef5'), team('t-platform', 'Platform', '#2f9e44'), team('t-mobile', 'Mobile', '#e8590c')];

/** A made-up screenshot: an app window with a sidebar, rows and the accent's button; `seed` varies the rows. */
export function screenshot(seed: number, accent: string) {
	const rows = Array.from({ length: 6 }, (_, i) => {
		const w = 140 + ((seed * 37 + i * 53) % 220);
		return `<rect x="180" y="${96 + i * 44}" width="16" height="16" rx="8" fill="${i % 3 ? '#dee2e6' : accent}"/><rect x="206" y="${100 + i * 44}" width="${w}" height="8" rx="4" fill="#adb5bd"/><rect x="560" y="${100 + i * 44}" width="40" height="8" rx="4" fill="#dee2e6"/>`;
	}).join('');
	return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 640 400"><rect width="640" height="400" rx="12" fill="#f8f9fa"/><rect width="640" height="36" rx="12" fill="#e9ecef"/><circle cx="20" cy="18" r="6" fill="#ff6b6b"/><circle cx="40" cy="18" r="6" fill="#fcc419"/><circle cx="60" cy="18" r="6" fill="#51cf66"/><rect x="0" y="36" width="156" height="364" fill="#f1f3f5"/>${[0, 1, 2, 3, 4].map((i) => `<rect x="20" y="${60 + i * 30}" width="${90 - i * 9}" height="8" rx="4" fill="${i === 1 ? accent : '#ced4da'}"/>`).join('')}<rect x="180" y="56" width="180" height="14" rx="7" fill="#495057"/><rect x="520" y="50" width="96" height="26" rx="8" fill="${accent}"/>${rows}</svg>`;
}

/** How an MR stands: its pipeline running (passes a minute after it's first asked about), passed or failed; merged; a draft. */
export type MrKind = 'running' | 'passed' | 'failed' | 'merged' | 'draft';

export type Row = {
	key: string;
	type: 'Epic' | 'Story' | 'Task' | 'Bug' | 'Sub-task';
	summary: string;
	status: 'todo' | 'progress' | 'review' | 'done';
	who: Who | null;
	priority?: 'Highest' | 'High' | 'Medium' | 'Low';
	/** days ago it last changed */
	ago: number;
	parent?: string;
	labels?: string[];
	points?: number;
	sprint?: boolean;
	team?: 0 | 1 | 2;
	/** days from now */
	start?: number;
	due?: number;
	reviewer?: Who;
	version?: string;
	text?: string;
	/** others' comments: who, what, days ago */
	comments?: Array<[Who, string, number]>;
	mr?: MrKind;
	/** screenshots attached, by file name */
	shots?: string[];
	reporter?: Who;
};

export const ROWS: Row[] = [
	// Orbit web: epics
	{ key: 'ORB-1', type: 'Epic', summary: 'Offline mode', status: 'progress', who: 'me', priority: 'High', ago: 0.3, start: -18, due: 12, team: 0, version: '24', text: 'Everything a user saw stays readable without a connection; edits queue and go out when it comes back.\n\n- Read: every list and issue opened before\n- Write: edits, comments, transitions\n- Conflicts: theirs wins, ours stays as a draft' },
	{ key: 'ORB-2', type: 'Epic', summary: 'Onboarding 2.0', status: 'progress', who: 'mira', priority: 'Medium', ago: 1, start: -10, due: 20, team: 0, version: '30', text: 'New users reach their first board in under a minute.' },
	{ key: 'ORB-3', type: 'Epic', summary: 'Performance budget', status: 'todo', who: 'leo', priority: 'Medium', ago: 3, start: 6, due: 34, team: 1, version: '30' },
	{ key: 'ORB-4', type: 'Epic', summary: 'Dark theme polish', status: 'done', who: 'yuki', priority: 'Low', ago: 13, start: -40, due: -14, team: 0, version: '23' },
	{ key: 'ORB-5', type: 'Epic', summary: 'Keyboard-first navigation', status: 'progress', who: 'noah', priority: 'Medium', ago: 0.8, start: -8, due: 18, team: 0, version: '24' },
	// Orbit web: the sprint
	{ key: 'ORB-12', type: 'Story', summary: 'Queue edits made offline and replay them in order', status: 'progress', who: 'me', priority: 'High', ago: 0.05, parent: 'ORB-1', points: 8, sprint: true, team: 0, start: -5, due: 3, reviewer: 'leo', version: '24', labels: ['offline'], mr: 'running', text: 'An edit made with no connection is kept and sent when one comes back, in the order it was made.\n\n- A conflict with someone else’s edit keeps theirs and shows ours as a draft\n- The queue survives a reload\n- A badge tells how many edits wait', comments: [['leo', 'What happens if two tabs replay the same queue?', 0.2], ['mira', 'Let’s make sure the badge reads well on a phone too', 0.1]], shots: ['queue-badge.png'] },
	{ key: 'ORB-13', type: 'Story', summary: 'Cache attachments for offline viewing', status: 'review', who: 'sana', priority: 'Medium', ago: 0.2, parent: 'ORB-1', points: 5, sprint: true, team: 0, start: -6, due: 1, reviewer: 'me', version: '24', labels: ['offline'], mr: 'passed', comments: [['sana', 'Ready for review: pictures come from the cache once seen', 0.2]] },
	{ key: 'ORB-14', type: 'Bug', summary: 'Sync spinner never stops after the laptop wakes up', status: 'todo', who: 'me', priority: 'Highest', ago: 0.4, parent: 'ORB-1', points: 3, sprint: true, team: 0, due: 0, version: '24', labels: ['offline', 'regression'], text: 'Close the lid for ten minutes, open it: the spinner in the sidebar keeps turning and nothing syncs until a reload.\n\n- Chrome 131, macOS\n- Happens with the network switched off too', comments: [['tomas', 'Happens to me every morning', 0.4], ['priya', 'Same on Windows after sleep', 0.3]], shots: ['spinner-stuck.png'] },
	{ key: 'ORB-15', type: 'Task', summary: 'Show the last synced time in the sidebar', status: 'done', who: 'yuki', priority: 'Low', ago: 2, parent: 'ORB-1', points: 2, sprint: true, team: 0, version: '24', mr: 'merged' },
	{ key: 'ORB-16', type: 'Story', summary: 'Welcome checklist on the first launch', status: 'progress', who: 'mira', priority: 'Medium', ago: 0.6, parent: 'ORB-2', points: 5, sprint: true, team: 0, start: -3, due: 6, reviewer: 'yuki', version: '30', labels: ['onboarding'], mr: 'draft', shots: ['checklist.png'] },
	{ key: 'ORB-17', type: 'Task', summary: 'Write copy for the empty states', status: 'review', who: 'yuki', priority: 'Low', ago: 0.8, parent: 'ORB-2', points: 2, sprint: true, team: 0, reviewer: 'mira', version: '30', labels: ['onboarding', 'copy'] },
	{ key: 'ORB-18', type: 'Bug', summary: 'Keyboard shortcuts sheet cuts off on small screens', status: 'todo', who: 'tomas', priority: 'Medium', ago: 1.5, parent: 'ORB-5', points: 1, sprint: true, team: 0, version: '24', labels: ['ui'] },
	{ key: 'ORB-19', type: 'Story', summary: 'Drag cards between board columns', status: 'done', who: 'me', priority: 'High', ago: 1.2, points: 5, sprint: true, team: 0, reviewer: 'sana', version: '24', labels: ['board'], mr: 'merged' },
	{ key: 'ORB-20', type: 'Task', summary: 'Import Jira filters as views', status: 'progress', who: 'leo', priority: 'Medium', ago: 0.9, points: 3, sprint: true, team: 1, start: -2, due: 4, version: '24', mr: 'failed' },
	{ key: 'ORB-21', type: 'Bug', summary: 'Avatar initials overlap the status chip', status: 'review', who: 'yuki', priority: 'Low', ago: 0.5, points: 1, sprint: true, team: 0, reviewer: 'me', version: '24', labels: ['ui'], mr: 'passed' },
	{ key: 'ORB-22', type: 'Story', summary: 'Command palette finds issues by key or title', status: 'todo', who: 'me', priority: 'Medium', ago: 2.5, parent: 'ORB-5', points: 3, sprint: true, team: 0, version: '24', labels: ['search'] },
	{ key: 'ORB-23', type: 'Sub-task', summary: 'Persist the queue in SQLite', status: 'done', who: 'me', priority: 'Medium', ago: 1.1, parent: 'ORB-12', sprint: true },
	{ key: 'ORB-24', type: 'Sub-task', summary: 'Replay with backoff on 429', status: 'progress', who: 'me', priority: 'Medium', ago: 0.1, parent: 'ORB-12', sprint: true },
	{ key: 'ORB-25', type: 'Sub-task', summary: 'Badge with the number of queued edits', status: 'todo', who: 'yuki', priority: 'Low', ago: 0.9, parent: 'ORB-12', sprint: true },
	{ key: 'ORB-26', type: 'Story', summary: 'J and K move through the list', status: 'done', who: 'noah', priority: 'Medium', ago: 3, parent: 'ORB-5', points: 2, sprint: true, team: 0, version: '24', labels: ['keyboard'], mr: 'merged' },
	{ key: 'ORB-27', type: 'Story', summary: 'Assign with a single keystroke', status: 'progress', who: 'noah', priority: 'Medium', ago: 0.35, parent: 'ORB-5', points: 3, sprint: true, team: 0, start: -1, due: 5, reviewer: 'me', version: '24', labels: ['keyboard'], mr: 'running' },
	{ key: 'ORB-28', type: 'Bug', summary: 'Esc closes two dialogs at once', status: 'review', who: 'elena', priority: 'Medium', ago: 0.45, parent: 'ORB-5', points: 1, sprint: true, team: 0, reviewer: 'noah', version: '24', labels: ['keyboard'], mr: 'passed' },
	{ key: 'ORB-29', type: 'Task', summary: 'Telemetry for time to first board', status: 'todo', who: 'priya', priority: 'Low', ago: 1.8, parent: 'ORB-2', points: 2, sprint: true, team: 1, version: '30', labels: ['analytics'] },
	// Orbit web: backlog
	{ key: 'ORB-30', type: 'Story', summary: 'Bundle size under 200 KB on first load', status: 'todo', who: 'leo', priority: 'Medium', ago: 3, parent: 'ORB-3', points: 8, team: 1, start: 7, due: 25, version: '30', labels: ['performance'] },
	{ key: 'ORB-31', type: 'Task', summary: 'Measure list scrolling at 10k issues', status: 'todo', who: 'sana', priority: 'Low', ago: 4, parent: 'ORB-3', points: 3, team: 1, start: 10, due: 18, version: '30', labels: ['performance'] },
	{ key: 'ORB-32', type: 'Story', summary: 'Invite teammates from the onboarding', status: 'todo', who: null, priority: 'Medium', ago: 5, parent: 'ORB-2', points: 5, team: 0, start: 4, due: 16, version: '30', labels: ['onboarding'] },
	{ key: 'ORB-33', type: 'Bug', summary: 'Pasted images lose their size in comments', status: 'todo', who: 'me', priority: 'High', ago: 0.7, points: 2, team: 0, due: -1, version: '24', labels: ['editor'], comments: [['mira', 'Repro: paste a screenshot from the clipboard, it comes out full width', 0.7]], shots: ['pasted-image.png'] },
	{ key: 'ORB-34', type: 'Task', summary: 'Contrast audit for the dark theme', status: 'done', who: 'yuki', priority: 'Medium', ago: 14, parent: 'ORB-4', points: 3, team: 0, version: '23' },
	{ key: 'ORB-35', type: 'Story', summary: 'Themes follow the system appearance', status: 'done', who: 'mira', priority: 'Medium', ago: 15, parent: 'ORB-4', points: 3, team: 0, version: '23', mr: 'merged' },
	{ key: 'ORB-36', type: 'Story', summary: 'Timeline view of epics by start and due dates', status: 'review', who: 'tomas', priority: 'High', ago: 0.15, points: 8, sprint: true, team: 0, start: -4, due: 2, reviewer: 'me', version: '24', labels: ['timeline'], mr: 'passed', comments: [['tomas', 'Dragging a bar’s end moves the due date now', 0.15], ['elena', 'Looks great in dark mode too', 0.1]], shots: ['timeline.png', 'timeline-dark.png'] },
	{ key: 'ORB-37', type: 'Story', summary: 'Lazy-load the editor', status: 'todo', who: 'leo', priority: 'Low', ago: 6, parent: 'ORB-3', points: 3, team: 1, start: 12, due: 22, version: '30', labels: ['performance'] },
	{ key: 'ORB-38', type: 'Bug', summary: 'Mentions popup opens off-screen near the bottom', status: 'todo', who: 'elena', priority: 'Medium', ago: 2.2, points: 2, team: 0, version: '24', labels: ['editor'] },
	{ key: 'ORB-39', type: 'Task', summary: 'Upgrade the editor to the latest major', status: 'done', who: 'elena', priority: 'Medium', ago: 4, points: 3, team: 0, version: '24', labels: ['deps'], mr: 'merged' },
	{ key: 'ORB-40', type: 'Story', summary: 'Saved searches in the sidebar', status: 'todo', who: 'me', priority: 'Medium', ago: 3.5, points: 5, team: 0, start: 9, due: 21, version: '30', labels: ['search'] },
	{ key: 'ORB-41', type: 'Bug', summary: 'Due date shows a day early in UTC−8', status: 'done', who: 'tomas', priority: 'High', ago: 5, points: 1, team: 0, version: '23', labels: ['dates'], mr: 'merged' },
	{ key: 'ORB-42', type: 'Task', summary: 'Playwright run on every merge request', status: 'done', who: 'priya', priority: 'Medium', ago: 7, points: 2, team: 1, version: '23', labels: ['ci'], mr: 'merged' },
	// Pulse API
	{ key: 'PLS-1', type: 'Epic', summary: 'Public API v2', status: 'progress', who: 'leo', priority: 'High', ago: 1, start: -20, due: 16, team: 1, version: '50', text: 'A versioned, documented API for integrations.\n\n- Cursor pagination everywhere\n- Rate limits per token\n- OpenAPI spec as the source of truth' },
	{ key: 'PLS-2', type: 'Epic', summary: 'Webhooks you can trust', status: 'todo', who: 'ben', priority: 'Medium', ago: 2, start: 2, due: 30, team: 1, version: '51' },
	{ key: 'PLS-4', type: 'Story', summary: 'Cursor pagination for /issues', status: 'progress', who: 'leo', priority: 'High', ago: 0.3, parent: 'PLS-1', points: 5, team: 1, start: -4, due: 5, reviewer: 'me', version: '50', labels: ['api'], mr: 'running' },
	{ key: 'PLS-5', type: 'Task', summary: 'Rate limit per token, not per IP', status: 'review', who: 'sana', priority: 'Highest', ago: 0.25, parent: 'PLS-1', points: 3, team: 1, reviewer: 'leo', version: '50', labels: ['api', 'security'], mr: 'failed', comments: [['sana', 'Kai, can you look at the Retry-After header handling?', 0.25], ['leo', 'The load test job is flaky, retrying', 0.2]] },
	{ key: 'PLS-6', type: 'Bug', summary: 'Webhook retries fire twice after a timeout', status: 'todo', who: 'me', priority: 'High', ago: 0.9, parent: 'PLS-2', points: 2, team: 1, due: 2, version: '51', labels: ['webhooks'] },
	{ key: 'PLS-7', type: 'Story', summary: 'OpenAPI spec published with every release', status: 'todo', who: 'tomas', priority: 'Medium', ago: 2, parent: 'PLS-1', points: 3, team: 1, start: 3, due: 14, version: '50', labels: ['docs'] },
	{ key: 'PLS-8', type: 'Task', summary: 'Rotate the signing keys', status: 'done', who: 'leo', priority: 'High', ago: 3, parent: 'PLS-1', points: 1, team: 1, version: '50', labels: ['security'], mr: 'merged' },
	{ key: 'PLS-9', type: 'Bug', summary: 'Search returns archived projects', status: 'progress', who: 'sana', priority: 'Medium', ago: 0.6, points: 2, team: 1, version: '50', mr: 'draft' },
	{ key: 'PLS-10', type: 'Task', summary: 'Health check reports the queue depth', status: 'todo', who: 'me', priority: 'Low', ago: 6, points: 1, team: 1, labels: ['ops'] },
	{ key: 'PLS-11', type: 'Story', summary: 'Sign webhook payloads with HMAC', status: 'progress', who: 'ben', priority: 'High', ago: 0.4, parent: 'PLS-2', points: 5, team: 1, start: -2, due: 8, reviewer: 'sana', version: '51', labels: ['webhooks', 'security'], mr: 'passed' },
	{ key: 'PLS-12', type: 'Story', summary: 'Delivery log for each webhook', status: 'todo', who: 'ben', priority: 'Medium', ago: 1.7, parent: 'PLS-2', points: 5, team: 1, start: 6, due: 20, version: '51', labels: ['webhooks'] },
	{ key: 'PLS-13', type: 'Task', summary: 'Move the queue to Postgres LISTEN/NOTIFY', status: 'review', who: 'priya', priority: 'Medium', ago: 0.55, points: 5, team: 1, reviewer: 'leo', version: '51', labels: ['infra'], mr: 'passed' },
	{ key: 'PLS-14', type: 'Bug', summary: '500 on a project key with a dash', status: 'done', who: 'tomas', priority: 'High', ago: 1.4, points: 1, team: 1, version: '50', labels: ['api'], mr: 'merged' },
	{ key: 'PLS-15', type: 'Task', summary: 'p95 latency dashboard', status: 'done', who: 'priya', priority: 'Low', ago: 4.5, points: 2, team: 1, version: '50', labels: ['ops'] },
	{ key: 'PLS-16', type: 'Story', summary: 'Idempotency keys for POST requests', status: 'todo', who: 'leo', priority: 'Medium', ago: 2.8, parent: 'PLS-1', points: 3, team: 1, start: 5, due: 15, version: '50', labels: ['api'] },
	{ key: 'PLS-17', type: 'Bug', summary: 'Token scopes ignored on /attachments', status: 'progress', who: 'me', priority: 'Highest', ago: 0.12, parent: 'PLS-1', points: 2, team: 1, due: 1, reviewer: 'sana', version: '50', labels: ['security'], mr: 'running', comments: [['ben', 'Found it while testing the new SDK', 0.3]] },
	// Helix mobile
	{ key: 'HLX-1', type: 'Epic', summary: 'Push notifications', status: 'progress', who: 'elena', priority: 'High', ago: 0.7, start: -14, due: 10, team: 2, version: '61' },
	{ key: 'HLX-2', type: 'Epic', summary: 'Home screen widgets', status: 'todo', who: 'noah', priority: 'Medium', ago: 3, start: 8, due: 40, team: 2, version: '62' },
	{ key: 'HLX-3', type: 'Epic', summary: 'Accessibility pass', status: 'progress', who: 'priya', priority: 'Medium', ago: 1.3, start: -6, due: 24, team: 2, version: '61' },
	{ key: 'HLX-4', type: 'Story', summary: 'Notify on mentions and assignments', status: 'review', who: 'elena', priority: 'High', ago: 0.18, parent: 'HLX-1', points: 5, team: 2, start: -6, due: 2, reviewer: 'me', version: '61', labels: ['push'], mr: 'passed', shots: ['notification.png'], comments: [['elena', 'Tested on iOS 18 and Android 15', 0.18]] },
	{ key: 'HLX-5', type: 'Story', summary: 'Quiet hours for notifications', status: 'progress', who: 'noah', priority: 'Medium', ago: 0.5, parent: 'HLX-1', points: 3, team: 2, start: -1, due: 7, version: '61', labels: ['push'], mr: 'draft' },
	{ key: 'HLX-6', type: 'Bug', summary: 'Badge count stays after reading on desktop', status: 'todo', who: 'me', priority: 'High', ago: 0.65, parent: 'HLX-1', points: 2, team: 2, due: 3, version: '61', labels: ['push'] },
	{ key: 'HLX-7', type: 'Task', summary: 'APNs key in the secrets store', status: 'done', who: 'ben', priority: 'Medium', ago: 2.4, parent: 'HLX-1', points: 1, team: 2, version: '61', labels: ['infra'], mr: 'merged' },
	{ key: 'HLX-8', type: 'Story', summary: 'VoiceOver reads issue rows in one go', status: 'progress', who: 'priya', priority: 'Medium', ago: 0.3, parent: 'HLX-3', points: 3, team: 2, start: -3, due: 6, reviewer: 'yuki', version: '61', labels: ['a11y'], mr: 'failed' },
	{ key: 'HLX-9', type: 'Bug', summary: 'Dynamic Type clips the board column titles', status: 'todo', who: 'yuki', priority: 'Medium', ago: 1.1, parent: 'HLX-3', points: 2, team: 2, version: '61', labels: ['a11y'] },
	{ key: 'HLX-10', type: 'Task', summary: 'Contrast of the status chips on OLED black', status: 'done', who: 'yuki', priority: 'Low', ago: 3.2, parent: 'HLX-3', points: 1, team: 2, version: '61', labels: ['a11y'], mr: 'merged' },
	{ key: 'HLX-11', type: 'Story', summary: 'Widget: my issues due this week', status: 'todo', who: 'noah', priority: 'Medium', ago: 3, parent: 'HLX-2', points: 5, team: 2, start: 9, due: 26, version: '62', labels: ['widgets'] },
	{ key: 'HLX-12', type: 'Story', summary: 'Widget: a board column at a glance', status: 'todo', who: null, priority: 'Low', ago: 4, parent: 'HLX-2', points: 8, team: 2, start: 18, due: 38, version: '62', labels: ['widgets'] },
	{ key: 'HLX-13', type: 'Bug', summary: 'Pull to refresh jumps the list on Android', status: 'progress', who: 'ben', priority: 'High', ago: 0.22, points: 2, team: 2, due: 1, reviewer: 'elena', version: '61', mr: 'running' },
	{ key: 'HLX-14', type: 'Bug', summary: 'Crash opening an issue from a cold start link', status: 'done', who: 'elena', priority: 'Highest', ago: 1.6, points: 3, team: 2, version: '60', labels: ['crash'], mr: 'merged' },
	{ key: 'HLX-15', type: 'Task', summary: 'Ship 1.9 to TestFlight', status: 'todo', who: 'me', priority: 'Medium', ago: 0.85, points: 1, team: 2, due: 4, version: '61', labels: ['release'] },
	{ key: 'HLX-16', type: 'Story', summary: 'Haptics on swipe actions', status: 'done', who: 'noah', priority: 'Low', ago: 5, points: 2, team: 2, version: '60', mr: 'merged' }
];

export const VERSIONS: Record<ProjectKey, Array<{ id: string; name: string; released: boolean; startDate: number; releaseDate: number }>> = {
	ORB: [
		{ id: '23', name: '2.3', released: true, startDate: -40, releaseDate: -12 },
		{ id: '24', name: '2.4', released: false, startDate: -11, releaseDate: 9 },
		{ id: '30', name: '3.0', released: false, startDate: 10, releaseDate: 45 }
	],
	PLS: [
		{ id: '50', name: 'v2 beta', released: false, startDate: -20, releaseDate: 16 },
		{ id: '51', name: 'v2.1', released: false, startDate: 2, releaseDate: 38 }
	],
	HLX: [
		{ id: '60', name: '1.8', released: true, startDate: -30, releaseDate: -5 },
		{ id: '61', name: '1.9', released: false, startDate: -4, releaseDate: 12 },
		{ id: '62', name: '2.0', released: false, startDate: 13, releaseDate: 50 }
	]
};

export const BOARDS = [
	{ id: 1, name: 'Orbit sprint board', type: 'scrum', project: 'ORB' as ProjectKey, favourite: true },
	{ id: 2, name: 'Pulse kanban', type: 'kanban', project: 'PLS' as ProjectKey, favourite: false },
	{ id: 3, name: 'Helix kanban', type: 'kanban', project: 'HLX' as ProjectKey, favourite: false }
];
