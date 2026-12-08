// Jira Server/DC's wiki markup as HTML, for reading: headings, paragraphs, lists, quotes, code, tables, rules, bold,
// italic, strikethrough, monospace and links. Everything is escaped first; only http(s) links become <a>.
// ponytail: the common subset; colours, panels, images and macros show as their text

const esc = (s: string) => s.replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]!);
// a mark's text: starts and ends with a non-space, around it the line's edge, a space or punctuation
const mark = (c: string, tag: string) => (s: string) =>
	s.replace(new RegExp(`(^|[\\s(\\[])\\${c}(\\S(?:.*?\\S)?)\\${c}(?=$|[\\s).,:;!?\\]])`, 'g'), `$1<${tag}>$2</${tag}>`);
const link = (u: string, t: string) => `<a href="${u}" target="_blank" rel="noreferrer">${t}</a>`;

/** One line's inline markup; `s` is already escaped. */
function inline(s: string) {
	s = s
		.replace(/\{\{(.+?)\}\}/g, '<code>$1</code>')
		.replace(/\[([^\]|]+)\|(https?:\/\/[^\]\s]+)\]/g, (_, t, u) => link(u, t))
		.replace(/\[(https?:\/\/[^\]\s]+)\]/g, (_, u) => link(u, u))
		.replace(/\[~([^\]]+)\]/g, '@$1');
	for (const f of [mark('*', 'strong'), mark('_', 'em'), mark('-', 'del'), mark('+', 'u')]) s = f(s);
	return s;
}

export function wiki(src: string): string {
	const out: string[] = [];
	const lines = src.replace(/\r\n?/g, '\n').split('\n');
	let lists = ''; // the open lists' markers, outermost first: "*#" is a numbered list in a bulleted one
	let para: string[] = [];
	let table = false;
	const flush = () => {
		if (para.length) out.push(`<p>${para.join('<br>')}</p>`);
		para = [];
	};
	const setLists = (want: string) => {
		let same = 0;
		while (same < Math.min(lists.length, want.length) && lists[same] === want[same]) same++;
		for (let i = lists.length - 1; i >= same; i--) out.push(lists[i] === '#' ? '</li></ol>' : '</li></ul>');
		// the next item of a list still open: its previous item ends
		if (want && same === want.length) out.push('</li>');
		for (let i = same; i < want.length; i++) out.push(want[i] === '#' ? '<ol>' : '<ul>');
		lists = want;
	};
	const endTable = () => table && (out.push('</table>'), (table = false));

	for (let n = 0; n < lines.length; n++) {
		const line = lines[n];
		const fence = line.match(/^\s*\{(code|noformat)(?::[^}]*)?\}(.*)$/);
		if (fence) {
			flush(), setLists(''), endTable();
			const body: string[] = [];
			let rest = fence[2];
			// the block ends at the next {code} / {noformat}, possibly on the same line
			for (;;) {
				const end = rest.indexOf(`{${fence[1]}}`);
				if (end !== -1) {
					body.push(rest.slice(0, end));
					break;
				}
				body.push(rest);
				if (++n >= lines.length) break;
				rest = lines[n];
			}
			out.push(`<pre><code>${esc(body.join('\n').replace(/^\n|\n$/g, ''))}</code></pre>`);
			continue;
		}
		const t = esc(line.trim());
		let m: RegExpMatchArray | null;
		if (!t) {
			flush(), setLists(''), endTable();
		} else if ((m = t.match(/^h([1-6])\.\s*(.*)$/))) {
			flush(), setLists(''), endTable();
			out.push(`<h${m[1]}>${inline(m[2])}</h${m[1]}>`);
		} else if ((m = t.match(/^([*#-]+)\s+(.*)$/)) && !/^-{4,}$/.test(t)) {
			flush(), endTable();
			setLists(m[1].replace(/-/g, '*'));
			out.push(`<li>${inline(m[2])}`);
		} else if (/^-{4,}$/.test(t)) {
			flush(), setLists(''), endTable();
			out.push('<hr>');
		} else if ((m = t.match(/^bq\.\s*(.*)$/))) {
			flush(), setLists(''), endTable();
			out.push(`<blockquote><p>${inline(m[1])}</p></blockquote>`);
		} else if (t.startsWith('|')) {
			flush(), setLists('');
			if (!table) out.push('<table>'), (table = true);
			const head = t.startsWith('||');
			const cells = t.replace(/^\|\|?|\|\|?$/g, '').split(head ? '||' : '|');
			out.push(`<tr>${cells.map((c) => `<${head ? 'th' : 'td'}>${inline(c.trim())}</${head ? 'th' : 'td'}>`).join('')}</tr>`);
		} else {
			setLists(''), endTable();
			para.push(inline(t));
		}
	}
	flush(), setLists(''), endTable();
	return out.join('');
}
