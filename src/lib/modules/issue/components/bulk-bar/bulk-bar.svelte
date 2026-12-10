<script lang="ts">
	import X from '@lucide/svelte/icons/x';
	import { assign, each } from '#lib/modules/issue/model/index.ts';
	import { me } from '#lib/modules/session/model/index.ts';
	import { PropPicker, type Prop } from '#lib/modules/issue/components/prop-picker/index.ts';
	import type { Box } from '#lib/shared/helpers/ui.ts';

	// the issues marked in a list (⌘-click, ⇧-click, X), and what to do to all of them at once
	let { keys, onclear, onerror }: { keys: string[]; onclear: () => void; onerror: (e: unknown) => void } = $props();

	let open = $state<{ what: Prop; anchor: Box; owner: Element } | null>(null);
	function show(what: Prop, e: MouseEvent) {
		const el = e.currentTarget as Element;
		open = open?.owner === el ? null : { what, anchor: el.getBoundingClientRect(), owner: el };
	}
	const assignMe = () => each([...keys], (k) => assign(k, $me!.user)).then((failed) => failed && onerror(new Error(failed)));

	const btn = 'h-control shrink-0 rounded-inner px-2 text-control text-text-muted hover:bg-hover hover:text-text';
</script>

<div class="fixed bottom-[calc(1rem+var(--page-bottom)+var(--tab-bar))] left-1/2 z-30 flex max-w-[calc(100vw-2rem)] -translate-x-1/2 items-center gap-1 overflow-x-auto rounded-lg border bg-card p-1 shadow-xl [scrollbar-width:none]" role="toolbar" aria-label="Marked issues">
	<span class="shrink-0 px-2 text-control text-text tabular-nums">{keys.length} marked</span>
	<button class={btn} onclick={(e) => show('status', e)}>Status</button>
	<button class={btn} onclick={(e) => show('assignee', e)}>Assignee</button>
	<button class={btn} onclick={(e) => show('priority', e)}>Priority</button>
	<button class={btn} onclick={(e) => show('labels', e)}>Labels</button>
	{#if $me}<button class={btn} onclick={assignMe}>Assign to me</button>{/if}
	<!-- first on a phone: the bar scrolls sideways there, and its way out must not be off screen -->
	<button class="grid size-control shrink-0 place-items-center rounded-inner text-text-faint hover:bg-hover hover:text-text max-md:order-first" aria-label="Unmark all" title="Unmark all (Esc)" onclick={onclear}><X class="size-icon" /></button>
</div>

{#if open}
	<PropPicker what={open.what} {keys} anchor={open.anchor} owner={open.owner} onclose={() => (open = null)} {onerror} />
{/if}
