// The editor's schema: what ADF has a node or mark for (src/lib/adf.ts), plus opaque atoms for the rest, so nothing in a
// Jira document is lost by editing it here.
import { Extension, Mark, Node } from '@tiptap/core';
import type { DOMOutputSpec } from '@tiptap/pm/model';
import Mention from '@tiptap/extension-mention';
import { TableKit } from '@tiptap/extension-table';
import { Placeholder } from '@tiptap/extensions';
import StarterKit from '@tiptap/starter-kit';
import type { SuggestionOptions } from '@tiptap/suggestion';
import type { File, View } from '#lib/shared/jira/adf.ts';
import { rest } from '#lib/shared/jira/api.ts';

/** An attachment's bytes, through the proxy (Jira serves them signed in). */
export const fileUrl = (f: File) => rest(`api/3/attachment/content/${encodeURIComponent(f.id)}`);

function file(f: File): DOMOutputSpec {
	const src = fileUrl(f);
	if (f.mime.startsWith('image/')) return ['a', { href: src, target: '_blank', rel: 'noreferrer', class: 'adf-image' }, ['img', { src, alt: f.name, loading: 'lazy' }]];
	if (f.mime.startsWith('video/')) return ['video', { src, controls: '', preload: 'metadata', class: 'adf-video', title: f.name }];
	return ['a', { href: src, target: '_blank', rel: 'noreferrer', class: 'adf-file' }, f.name];
}

/** How an opaque atom shows (`view`, made by toPm). Its `adf` is what goes back to Jira. */
function show(v: View | null, inline: boolean): DOMOutputSpec {
	const tag = inline ? 'span' : 'div';
	if (v?.files?.length) return [tag, { class: 'adf-files', contenteditable: 'false' }, ...v.files.map(file)];
	if (v?.href) return ['a', { href: v.href, target: '_blank', rel: 'noreferrer' }, v.text || v.href];
	return [tag, { class: `adf-opaque adf-${v?.kind ?? 'text'}`, contenteditable: 'false', title: inline ? null : 'Edit this in Jira' }, v?.text || (v?.kind ?? '')];
}

const opaque = (name: string, inline: boolean) =>
	Node.create({
		name,
		group: inline ? 'inline' : 'block',
		inline,
		atom: true,
		selectable: true,
		addAttributes: () => ({ adf: { default: null, rendered: false }, view: { default: null, rendered: false } }),
		renderHTML: ({ node }) => show(node.attrs.view, inline)
	});

/** Text marks Tiptap has no mark for (colour, sub/superscript…), carried as they are; a text colour shows. */
const AdfMarks = Mark.create({
	name: 'adfMarks',
	inclusive: false,
	addAttributes: () => ({ marks: { default: [], rendered: false } }),
	renderHTML: ({ mark }) => {
		const color = mark.attrs.marks.find((m: any) => m.type === 'textColor')?.attrs?.color;
		return ['span', /^#[0-9a-f]{3,8}$/i.test(color ?? '') ? { style: `color: ${color}` } : {}, 0];
	}
});

/** Keeps the ADF extras Tiptap has no use for (a table's layout, a cell's background, a paragraph's alignment). */
const AdfAttrs = Extension.create({
	name: 'adfAttrs',
	addGlobalAttributes: () => [{ types: ['table', 'tableCell', 'tableHeader', 'paragraph', 'heading'], attributes: { adf: { default: null, rendered: false } } }]
});

export type Person = { id: string; label: string };

/** `people`: the `@` suggestion's search and menu; without it mentions show but can't be typed. */
export const extensions = (placeholder = '', people?: Partial<SuggestionOptions<Person>>) => [
	StarterKit.configure({ link: { autolink: true, openOnClick: false, defaultProtocol: 'https' }, trailingNode: false }),
	TableKit.configure({ table: { resizable: false } }),
	Mention.configure({ HTMLAttributes: { class: 'mention' }, ...(people && { suggestion: people }) }),
	opaque('adfBlock', false),
	opaque('adfInline', true),
	AdfMarks,
	AdfAttrs,
	Placeholder.configure({ placeholder })
];
