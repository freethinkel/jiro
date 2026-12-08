// Jira Cloud's rich text (ADF, the Atlassian Document Format) to and from Tiptap's JSON. Both are ProseMirror documents,
// so most nodes map one to one, tables and mentions included. What Tiptap has no node or mark for (attachments, panels,
// emoji, text colour…) becomes an opaque atom that holds the original ADF in `adf`: shown, not editable, and written
// back exactly as it came, so editing the text around it loses nothing in Jira. Its `view` is only how it shows.
// A table's, cell's or paragraph's extras Tiptap has no use for (layout, background, alignment) ride along in `adf` too.

export type Adf = { type: string; attrs?: Record<string, any>; content?: Adf[]; marks?: Mark[]; text?: string; version?: number };
type Mark = { type: string; attrs?: Record<string, any> };
export type Pm = { type: string; attrs?: Record<string, any>; content?: Pm[]; marks?: Mark[]; text?: string };
/** An issue's attachment, which an ADF `media` names by its file name. */
export type File = { id: string; name: string; mime: string };
/** How an opaque atom shows: a file of the issue's, a link, or text. */
export type View = { files?: File[]; href?: string; text?: string; kind?: string };

const NODES: Record<string, string> = {
	paragraph: 'paragraph',
	heading: 'heading',
	bulletList: 'bulletList',
	orderedList: 'orderedList',
	listItem: 'listItem',
	codeBlock: 'codeBlock',
	blockquote: 'blockquote',
	rule: 'horizontalRule',
	hardBreak: 'hardBreak',
	text: 'text',
	table: 'table',
	tableRow: 'tableRow',
	tableHeader: 'tableHeader',
	tableCell: 'tableCell',
	mention: 'mention'
};
const MARKS: Record<string, string> = { strong: 'bold', em: 'italic', code: 'code', strike: 'strike', underline: 'underline', link: 'link' };
const flip = (o: Record<string, string>) => Object.fromEntries(Object.entries(o).map(([k, v]) => [v, k]));
const BACK_NODES = flip(NODES);
const BACK_MARKS = flip(MARKS);
const INLINE = new Set(['emoji', 'inlineCard', 'status', 'date', 'mediaInline', 'placeholder', 'inlineExtension']);

/** Only web and mail links: a `javascript:` href never reaches the page. */
const safe = (href: unknown): href is string => typeof href === 'string' && /^(https?:|mailto:)/i.test(href);

const text = (t: string, marks?: Mark[]): Pm => ({ type: 'text', text: t, ...(marks?.length ? { marks } : {}) });
const para = (content: Pm[]): Pm => ({ type: 'paragraph', ...(content.length ? { content } : {}) });

/** The text an ADF subtree reads as: what an opaque atom shows of a panel or an expand. */
const plain = (n: Adf): string =>
	n.type === 'text' ? (n.text ?? '') : n.type === 'hardBreak' ? '\n' : [n.attrs?.title, ...(n.content ?? []).map(plain)].filter(Boolean).join(n.content?.some((c) => c.content) ? '\n' : '');

const ENTITY: Record<string, string> = { '&amp;': '&', '&lt;': '<', '&gt;': '>', '&quot;': '"', '&#39;': "'" };

/**
 * Names the document's media that came without a name (`alt`: most pasted into a comment), by Jira's own rendering of
 * the same document (`renderedFields`), which shows its files in the same order: an image or file by its attachment's
 * id, a video by its name. When the counts differ, nothing is guessed and the document stays as it is.
 */
export function nameMedia(adf: Adf | null | undefined, html: string | undefined, files: File[]): Adf | null | undefined {
	if (!adf || typeof adf !== 'object' || !html) return adf;
	const media: Adf[] = [];
	const find = (n: Adf) => (n.type === 'media' || n.type === 'mediaInline' ? media.push(n) : n.content?.forEach(find));
	find(adf);
	if (!media.length || media.every((m) => m.attrs?.alt)) return adf;
	const byId = new Map(files.map((f) => [f.id, f.name]));
	const shown: { key: string; name?: string }[] = [];
	// ponytail: the same file twice in a row (a link around its own image) counts once
	for (const m of html.matchAll(/attachment\/(?:content|thumbnail)\/(\d+)|Unable to embed resource: (.+?) of type/g)) {
		const key = m[1] ?? m[2];
		if (shown.at(-1)?.key !== key) shown.push({ key, name: m[1] ? byId.get(m[1]) : m[2].replace(/&(amp|lt|gt|quot|#39);/g, (e) => ENTITY[e]) });
	}
	if (shown.length !== media.length) return adf;
	let n = 0;
	const name = (node: Adf): Adf => {
		if (node.type === 'media' || node.type === 'mediaInline') {
			const alt = shown[n++].name;
			return node.attrs?.alt || !alt ? node : { ...node, attrs: { ...node.attrs, alt } };
		}
		return node.content ? { ...node, content: node.content.map(name) } : node;
	};
	return name(adf);
}

/**
 * Puts the names the `before` documents (this issue's, named by `nameMedia` last time) gave their media on `adf`'s
 * nameless ones, by media id: a refetch shows its files at once instead of as missing until Jira's rendering comes.
 */
export function keepNames(adf: unknown, before: unknown[]): unknown {
	const names = new Map<string, string>();
	const media = (n: Adf): boolean => n.type === 'media' || n.type === 'mediaInline';
	const find = (n: Adf) => (media(n) ? n.attrs?.id && n.attrs.alt && names.set(n.attrs.id, n.attrs.alt) : n.content?.forEach(find));
	for (const d of before) if (d && typeof d === 'object') find(d as Adf);
	if (!names.size || !adf || typeof adf !== 'object') return adf;
	const name = (n: Adf): Adf =>
		media(n) ? (n.attrs?.alt || !names.has(n.attrs?.id) ? n : { ...n, attrs: { ...n.attrs, alt: names.get(n.attrs!.id) } }) : n.content ? { ...n, content: n.content.map(name) } : n;
	return name(adf as Adf);
}

/** ADF to Tiptap JSON; `files` are the issue's attachments, which the document's media are shown from. */
export function toPm(adf: Adf | null | undefined, files: File[] = []): Pm {
	const media = (n: Adf): File[] => (n.type === 'media' || n.type === 'mediaInline' ? files.filter((f) => f.name === n.attrs?.alt).slice(0, 1) : (n.content ?? []).flatMap(media));

	function view(n: Adf): View {
		const found = media(n);
		if (found.length) return { files: found };
		if (n.type === 'inlineCard' || n.type === 'blockCard' || n.type === 'embedCard') return safe(n.attrs?.url) ? { href: n.attrs!.url, text: n.attrs!.url } : { text: '' };
		if (n.type === 'date') return { text: new Date(Number(n.attrs?.timestamp)).toLocaleDateString() };
		if (n.type === 'emoji') return { text: n.attrs?.text || n.attrs?.shortName || '' };
		if (n.type === 'status') return { text: n.attrs?.text ?? '', kind: 'status' };
		if (/^media/.test(n.type)) return { text: n.attrs?.alt ?? 'attachment', kind: 'missing' };
		return { text: plain(n).trim(), kind: n.type };
	}
	const opaque = (n: Adf, inline: boolean): Pm => ({ type: inline ? 'adfInline' : 'adfBlock', attrs: { adf: n, view: view(n) } });

	function marks(ms: Mark[] = []): Mark[] {
		const out: Mark[] = [];
		const other: Mark[] = [];
		for (const m of ms) {
			const type = MARKS[m.type];
			if (type === 'link' && safe(m.attrs?.href)) out.push({ type, attrs: { href: m.attrs!.href } });
			else if (type && type !== 'link') out.push({ type });
			else other.push(m); // text colour, sub/superscript, annotations, a link Jiro won't render
		}
		if (other.length) out.push({ type: 'adfMarks', attrs: { marks: other } });
		return out;
	}

	function inline(n: Adf): Pm[] {
		switch (n.type) {
			case 'text':
				return n.text ? [text(n.text, marks(n.marks))] : [];
			case 'hardBreak':
				return [{ type: 'hardBreak' }];
			case 'mention':
				return [{ type: 'mention', attrs: { id: n.attrs?.id, label: String(n.attrs?.text ?? '').replace(/^@/, '') || null } }];
			default:
				return [opaque(n, true)];
		}
	}

	// block marks (alignment, indentation) kept in `adf`
	const extra = (n: Adf) => (n.marks?.length ? { adf: { marks: n.marks } } : {});

	function block(n: Adf): Pm[] {
		const kids = () => (n.content ?? []).flatMap(block);
		switch (n.type) {
			case 'paragraph':
				return [{ ...para((n.content ?? []).flatMap(inline)), ...(n.marks?.length ? { attrs: extra(n) } : {}) }];
			case 'heading':
				return [{ type: 'heading', attrs: { level: Math.min(6, Math.max(1, n.attrs?.level ?? 1)), ...extra(n) }, content: (n.content ?? []).flatMap(inline) }];
			case 'bulletList':
			case 'blockquote':
				return [{ type: NODES[n.type], content: kids() }];
			case 'listItem': {
				// a list item opens with a paragraph in Tiptap; ADF lets it open with a code block or a media
				const content = kids();
				return [{ type: 'listItem', content: content[0]?.type === 'paragraph' ? content : [para([]), ...content] }];
			}
			case 'orderedList':
				return [{ type: 'orderedList', attrs: { start: n.attrs?.order ?? 1 }, content: kids() }];
			case 'codeBlock':
				return [{ type: 'codeBlock', attrs: { language: n.attrs?.language ?? null }, content: (n.content ?? []).filter((t) => t.text).map((t) => text(t.text!)) }];
			case 'rule':
				return [{ type: 'horizontalRule' }];
			case 'table':
				return [{ type: 'table', attrs: { adf: n.attrs ?? null }, content: (n.content ?? []).map((row) => ({ type: 'tableRow', content: (row.content ?? []).map(cell) })) }];
			default:
				// a stray inline node at block level is wrapped; anything else is one opaque block
				return INLINE.has(n.type) ? [para([opaque(n, true)])] : [opaque(n, false)];
		}
	}

	function cell(c: Adf): Pm {
		const { colspan = 1, rowspan = 1, colwidth = null, ...rest } = c.attrs ?? {};
		const content = (c.content ?? []).flatMap(block);
		return { type: c.type === 'tableHeader' ? 'tableHeader' : 'tableCell', attrs: { colspan, rowspan, colwidth, adf: Object.keys(rest).length ? rest : null }, content: content.length ? content : [para([])] };
	}

	const content = (adf?.content ?? []).flatMap(block);
	return { type: 'doc', content: content.length ? content : [para([])] };
}

/** Tiptap JSON to ADF; null for an empty document (Jira's "no description"). */
export function toAdf(doc: Pm): Adf | null {
	function marks(ms: Mark[] = []): Mark[] | undefined {
		let out = ms.flatMap((m): Mark[] => (m.type === 'adfMarks' ? (m.attrs?.marks ?? []) : !BACK_MARKS[m.type] ? [] : m.type === 'link' ? [{ type: 'link', attrs: { href: m.attrs?.href } }] : [{ type: BACK_MARKS[m.type] }]));
		// ADF lets code combine with a link only: Jira refuses bold code
		if (out.some((m) => m.type === 'code')) out = out.filter((m) => m.type === 'code' || m.type === 'link');
		return out.length ? out : undefined;
	}
	function node(n: Pm): Adf | null {
		if (n.type === 'adfBlock' || n.type === 'adfInline') return n.attrs?.adf ?? null;
		const type = BACK_NODES[n.type];
		if (!type) return null;
		if (type === 'text') return n.text ? { type, text: n.text, ...(marks(n.marks) ? { marks: marks(n.marks) } : {}) } : null;
		if (type === 'mention') return { type, attrs: { id: n.attrs?.id, text: `@${n.attrs?.label ?? ''}` } };
		const out: Adf = { type };
		if (type === 'heading') out.attrs = { level: n.attrs?.level ?? 1 };
		if (type === 'orderedList' && (n.attrs?.start ?? 1) !== 1) out.attrs = { order: n.attrs!.start };
		if (type === 'codeBlock' && n.attrs?.language) out.attrs = { language: n.attrs.language };
		if (type === 'table' && n.attrs?.adf) out.attrs = n.attrs.adf;
		if (type === 'tableCell' || type === 'tableHeader') {
			const a = { ...n.attrs?.adf, ...(n.attrs?.colspan > 1 && { colspan: n.attrs!.colspan }), ...(n.attrs?.rowspan > 1 && { rowspan: n.attrs!.rowspan }), ...(n.attrs?.colwidth && { colwidth: n.attrs!.colwidth }) };
			if (Object.keys(a).length) out.attrs = a;
		}
		if ((type === 'paragraph' || type === 'heading') && n.attrs?.adf?.marks) out.marks = n.attrs.adf.marks;
		let content = (n.content ?? []).map(node).filter((c): c is Adf => !!c);
		// the empty paragraph Tiptap needs before a list item's code block or media is not Jira's
		if (type === 'listItem' && content.length > 1 && content[0].type === 'paragraph' && !content[0].content) content = content.slice(1);
		if (content.length) out.content = content;
		return out;
	}
	const blocks = (doc.content ?? []).map(node).filter((c): c is Adf => !!c);
	if (blocks.every((b) => b.type === 'paragraph' && !b.content && !b.marks)) return null;
	return { type: 'doc', version: 1, content: blocks };
}

/**
 * A Tiptap node for a file just attached to the issue: Jira's media node by the file's media id (an image or video on
 * its own, another file as a card), shown from the file like any other media.
 */
export function mediaNode(f: File, mediaId: string): Pm {
	const media: Adf = { type: 'media', attrs: { type: 'file', id: mediaId, collection: '', alt: f.name } };
	const single = /^(image|video)\//.test(f.mime);
	return { type: 'adfBlock', attrs: { adf: single ? { type: 'mediaSingle', attrs: { layout: 'center' }, content: [media] } : { type: 'mediaGroup', content: [media] }, view: { files: [f] } } };
}
