// bun test: Jira Cloud's ADF through Tiptap and back
import { expect, test } from 'bun:test';
import { getSchema } from '@tiptap/core';
import { mediaNode, toAdf, toPm, type Adf, type File } from '#lib/shared/jira/adf.ts';
import { extensions } from '#lib/shared/components/editor/schema.ts';

const doc = (...content: Adf[]): Adf => ({ type: 'doc', version: 1, content });
const p = (...content: Adf[]): Adf => ({ type: 'paragraph', content });
const t = (text: string, ...marks: string[]): Adf => ({ type: 'text', text, ...(marks.length ? { marks: marks.map((type) => ({ type })) } : {}) });

// through Tiptap's own schema, as the editor holds it: an attribute the schema doesn't declare would be dropped here
const schema = getSchema(extensions());
const roundTrip = (adf: Adf, files: File[] = []) => toAdf(schema.nodeFromJSON(toPm(adf, files)).toJSON());

test('what Tiptap has a node for goes there and back unchanged', () => {
	const adf = doc(
		{ type: 'heading', attrs: { level: 2 }, content: [t('Goal')] },
		p(t('plain '), t('bold', 'strong'), t(' and '), { type: 'text', text: 'a link', marks: [{ type: 'link', attrs: { href: 'https://x.dev' } }] }),
		{ type: 'bulletList', content: [{ type: 'listItem', content: [p(t('one'))] }] },
		{ type: 'orderedList', attrs: { order: 3 }, content: [{ type: 'listItem', content: [p(t('three'))] }] },
		{ type: 'codeBlock', attrs: { language: 'ts' }, content: [t('let a = 1')] },
		{ type: 'blockquote', content: [p(t('quoted', 'em'))] },
		{ type: 'rule' },
		p(t('line'), { type: 'hardBreak' }, t('next'), { type: 'mention', attrs: { id: 'acc-1', text: '@Ann Lee' } }),
		{
			type: 'table',
			attrs: { isNumberColumnEnabled: false, layout: 'default' },
			content: [
				{ type: 'tableRow', content: [{ type: 'tableHeader', content: [p(t('Name'))] }, { type: 'tableHeader', attrs: { colwidth: [120] }, content: [p(t('Role'))] }] },
				{ type: 'tableRow', content: [{ type: 'tableCell', attrs: { background: '#deebff', colspan: 2 }, content: [p(t('Ann'))] }] }
			]
		}
	);
	expect(roundTrip(adf)).toEqual(adf);
});

test('what Tiptap has no node for comes back exactly as it came', () => {
	const adf = doc(
		{ type: 'mediaSingle', attrs: { layout: 'center' }, content: [{ type: 'media', attrs: { type: 'file', id: 'u-1', alt: 'shot.png', collection: '' } }] },
		{ type: 'panel', attrs: { panelType: 'info' }, content: [p(t('Heads up'))] },
		p(t('ok '), { type: 'emoji', attrs: { shortName: ':+1:', text: '👍' } }, { type: 'text', text: 'red', marks: [{ type: 'strong' }, { type: 'textColor', attrs: { color: '#ff0000' } }] }),
		{ type: 'paragraph', marks: [{ type: 'alignment', attrs: { align: 'center' } }], content: [t('centred')] },
		{ type: 'bulletList', content: [{ type: 'listItem', content: [{ type: 'codeBlock', content: [t('x')] }] }] }
	);
	expect(roundTrip(adf, [{ id: '7', name: 'shot.png', mime: 'image/png' }])).toEqual(adf);
});

test('a media shows its attachment by file name', () => {
	const pm = toPm(doc({ type: 'mediaSingle', content: [{ type: 'media', attrs: { alt: 'a.mov' } }] }), [{ id: '9', name: 'a.mov', mime: 'video/quicktime' }]);
	expect(pm.content![0].attrs!.view.files[0].id).toBe('9');
});

test('unsafe links are never links; code keeps only a link; empty is null', () => {
	const pm = toPm(doc(p({ type: 'text', text: 'x', marks: [{ type: 'link', attrs: { href: 'javascript:alert(1)' } }] })));
	// kept for Jira as an unknown mark, never rendered as a link
	expect(pm.content![0].content![0].marks).toEqual([{ type: 'adfMarks', attrs: { marks: [{ type: 'link', attrs: { href: 'javascript:alert(1)' } }] } }]);
	expect(toAdf({ type: 'doc', content: [{ type: 'paragraph', content: [{ type: 'text', text: 'c', marks: [{ type: 'bold' }, { type: 'code' }] }] }] })).toEqual(doc(p(t('c', 'code'))));
	expect(toAdf({ type: 'doc', content: [{ type: 'paragraph' }] })).toBeNull();
	expect(toPm(null)).toEqual({ type: 'doc', content: [{ type: 'paragraph' }] });
});

test('mediaNode: an attached file goes to Jira as a media node by its media id, and shows from the file', () => {
	const png = { id: '7', name: 'a.png', mime: 'image/png' };
	const doc = { type: 'doc', content: [mediaNode(png, 'uuid-1'), mediaNode({ id: '8', name: 'log.txt', mime: 'text/plain' }, 'uuid-2')] };
	expect(doc.content[0].attrs?.view).toEqual({ files: [png] });
	expect(toAdf(doc)?.content).toEqual([
		{ type: 'mediaSingle', attrs: { layout: 'center' }, content: [{ type: 'media', attrs: { type: 'file', id: 'uuid-1', collection: '', alt: 'a.png' } }] },
		{ type: 'mediaGroup', content: [{ type: 'media', attrs: { type: 'file', id: 'uuid-2', collection: '', alt: 'log.txt' } }] }
	]);
});

test("a comment's unnamed media take their names from Jira's rendering of it, in order", async () => {
	const { nameMedia } = await import('#lib/shared/jira/adf.ts');
	const media = (alt?: string): Adf => ({ type: 'mediaSingle', content: [{ type: 'media', attrs: { type: 'file', id: crypto.randomUUID(), collection: '', ...(alt && { alt }) } }] });
	const files: File[] = [{ id: '7', name: 'shot.png', mime: 'image/png' }, { id: '8', name: 'named.png', mime: 'image/png' }];
	const html =
		'<p><a href="/rest/api/3/attachment/content/7"><img src="/rest/api/3/attachment/thumbnail/7"></a></p>' +
		'<img src="https://x.atlassian.net/rest/api/3/attachment/content/8" alt="named.png">' +
		'<span class="error">Unable to embed resource: a&amp;b.mp4 of type video/mp4</span>';
	const named = nameMedia(doc(media(), media('named.png'), p(t('text')), media()), html, files) as Adf;
	expect(named.content!.map((n) => n.content?.[0].attrs?.alt)).toEqual(['shot.png', 'named.png', undefined, 'a&b.mp4']);
	// shown as images and a video, not as missing files
	expect(JSON.stringify(toPm(named, [...files, { id: '9', name: 'a&b.mp4', mime: 'video/mp4' }]))).not.toContain('missing');
	// a count that doesn't add up: nothing guessed
	const two = doc(media(), media());
	expect(nameMedia(two, html, files)).toBe(two);
});

test('a refetched document keeps the names its media had last time, by media id', async () => {
	const { keepNames } = await import('#lib/shared/jira/adf.ts');
	const media = (id: string, alt?: string): Adf => ({ type: 'mediaSingle', content: [{ type: 'media', attrs: { type: 'file', id, collection: '', ...(alt && { alt }) } }] });
	const before = [doc(media('a', 'clip.mp4')), doc(p(t('a comment')), media('b', 'shot.png'))];
	const kept = keepNames(doc(media('b'), media('a'), media('new')), before) as Adf;
	expect(kept.content!.map((n) => n.content?.[0].attrs?.alt)).toEqual(['shot.png', 'clip.mp4', undefined]);
	// nothing named before: the document as it is
	const plain = doc(media('a'));
	expect(keepNames(plain, [null, 'wiki'])).toBe(plain);
});
