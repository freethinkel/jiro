<script lang="ts" module>
	import { Editor, generateHTML } from '@tiptap/core';
	import type { SuggestionProps } from '@tiptap/suggestion';
	import { toPm, type Adf, type File as Attached, type Pm } from '#lib/shared/jira/adf.ts';
	import { extensions, type Person } from './schema.ts';
	import './editor.css';

	const SCHEMA = extensions();

	/** A comment to show, not edit; `files`: the issue's attachments its media show. */
	export const html = (adf: Adf | null, files?: Attached[]) => generateHTML(toPm(adf, files), SCHEMA);
</script>

<script lang="ts">
	import { onDestroy, onMount } from 'svelte';
	import type { User } from '#lib/shared/jira/api.ts';
	import { Avatar } from '#lib/shared/components/avatar/index.ts';
	import { Popup } from '#lib/shared/components/popup/index.ts';

	/**
	 * Tiptap over a Tiptap JSON document. `onsave` gets it on blur and 800 ms into typing, only when it changed; `doc`
	 * follows every keystroke (a composer binds it); ⌘↩ calls `onsubmit`; `people` finds whom `@` mentions.
	 */
	let {
		content,
		doc = $bindable(),
		placeholder = '',
		people,
		upload,
		onsave,
		onsubmit,
		class: cls = ''
	}: {
		content: Pm;
		doc?: Pm;
		placeholder?: string;
		people?: (query: string, early?: (cached: User[]) => void) => Promise<User[]>;
		/** Attaches pasted or dropped files and answers the nodes that show them, put in at the cursor. */
		upload?: (files: File[]) => Promise<Pm[]>;
		onsave?: (doc: Pm) => void;
		onsubmit?: () => void;
		class?: string;
	} = $props();

	let host: HTMLDivElement;
	let editor = $state.raw<Editor>();
	// the document as Jira has it, as far as this editor knows: saved only when the editor's differs from it
	let baseline = '';
	let timer: ReturnType<typeof setTimeout> | undefined;

	// the `@` menu: Tiptap's suggestion drives it, this renders it
	let menu = $state.raw<SuggestionProps<Person, Person> | null>(null);
	let found = $state.raw<User[]>([]);
	let index = $state(0);
	// the `@` query asked last: answers to the ones before it come too late
	let asked = 0;
	const pick = (u: User | undefined) => u && menu?.command({ id: u.id, label: u.name });

	function save() {
		clearTimeout(timer);
		if (!editor || !onsave) return;
		const json = JSON.stringify(editor.getJSON());
		if (json === baseline) return;
		baseline = json;
		onsave(editor.getJSON());
	}

	// pasted or dropped files are attached to the issue, then shown where the cursor is; text goes Tiptap's way
	let uploading = $state(0);
	function files(data: DataTransfer | null) {
		const list = [...(data?.files ?? [])];
		if (!upload || !list.length) return false;
		uploading++;
		upload(list)
			.then((nodes) => nodes.length && editor?.chain().focus().insertContent(nodes).run())
			.finally(() => uploading--);
		return true;
	}

	onMount(() => {
		editor = new Editor({
			element: host,
			extensions: extensions(
				placeholder,
				people && {
					// the users come as `found`: Tiptap's items are the mention's attrs, a User carries the avatar too
					// the cached people as the query is typed, Jira's added when they come; an answer to an older query is dropped
					items: ({ query }) => {
						const n = ++asked;
						const show = (u: User[], first = false) => {
							if (n !== asked) return;
							found = u;
							index = first ? 0 : Math.min(index, Math.max(0, u.length - 1));
						};
						people(query, (u) => show(u, true)).then((u) => show(u));
						return [];
					},
					render: () => ({
						onStart: (p) => (menu = p),
						onUpdate: (p) => (menu = p),
						onExit: () => ((menu = null), (found = []), asked++),
						onKeyDown: ({ event }) => {
							if (!found.length) return false;
							if (event.key === 'ArrowDown' || event.key === 'ArrowUp') index = (index + (event.key === 'ArrowDown' ? 1 : found.length - 1)) % found.length;
							else if (event.key === 'Enter' || event.key === 'Tab') pick(found[index]);
							else if (event.key === 'Escape') menu = null;
							else return false;
							return true;
						}
					})
				}
			),
			content,
			editorProps: {
				handleKeyDown: (_v, e) => (e.key === 'Enter' && (e.metaKey || e.ctrlKey) && onsubmit ? (save(), onsubmit(), true) : false),
				handlePaste: (_v, e) => files(e.clipboardData),
				handleDrop: (_v, e) => files(e.dataTransfer)
			},
			onUpdate: ({ editor: e }) => {
				doc = e.getJSON();
				clearTimeout(timer);
				timer = setTimeout(save, 800);
			},
			onBlur: save
		});
		baseline = JSON.stringify(editor.getJSON());
		doc = editor.getJSON();
	});

	// Jira's copy changed (a sync, another tab): shown unless it is being edited here
	$effect(() => {
		const e = editor;
		const next = content;
		if (!e || e.isFocused) return;
		e.commands.setContent(next, { emitUpdate: false });
		baseline = JSON.stringify(e.getJSON());
	});

	onDestroy(() => {
		save();
		editor?.destroy();
	});

	const at = $derived(menu?.clientRect?.());
</script>

<div bind:this={host} class="{cls} {uploading ? 'opacity-60' : ''}" aria-busy={uploading > 0}></div>

{#if menu && at && found.length}
	<!-- at the caret: under it, above when the window ends first -->
	<Popup anchor={at} class="z-50 flex max-h-72 w-60 flex-col overflow-y-auto rounded-lg border bg-card p-1 shadow-xl" role="listbox">
		{#each found as u, i (u.id)}
			<!-- mousedown: a click would blur the editor first and end the suggestion -->
			<button class="flex h-control w-full shrink-0 items-center gap-2 rounded-inner px-2 text-left text-text {i === index ? 'bg-hover' : ''}" role="option" aria-selected={i === index} onmousedown={(e) => (e.preventDefault(), pick(u))} onmouseenter={() => (index = i)}>
				<Avatar user={u} /><span class="truncate">{u.name}</span>
			</button>
		{/each}
	</Popup>
{/if}
