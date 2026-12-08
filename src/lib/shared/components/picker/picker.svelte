<script lang="ts" generics="T">
	import Check from '@lucide/svelte/icons/check';
	import type { Snippet } from 'svelte';
	import { dismissOn, place, type Box } from '#lib/shared/helpers/ui.ts';

	let {
		anchor,
		owner,
		options,
		current,
		multi = false,
		placeholder,
		icon,
		create,
		onquery,
		onpick,
		onclose
	}: {
		anchor: Box;
		/** The element that opened it: a press there is left to its own click, which toggles the picker. */
		owner?: Element;
		options: Array<{ id: string; label: string; value: T }>;
		/** The checked option, or with `multi` the checked ones. */
		current?: string | string[];
		/** Picking toggles and keeps it open. */
		multi?: boolean;
		placeholder: string;
		icon?: Snippet<[T]>;
		/** An option for what was typed when no option is called that: a new label. */
		create?: (query: string) => { id: string; label: string; value: T };
		/** Told what is typed: the owner may answer with other options (a search of people). */
		onquery?: (query: string) => void;
		onpick: (value: T) => void;
		onclose: () => void;
	} = $props();

	let el = $state<HTMLDivElement>();
	let query = $state('');
	let active = $state(0);
	let at = $state({ x: -9999, y: 0 });
	const shown = $derived.by(() => {
		const q = query.trim().toLowerCase();
		const found = options.filter((o) => o.label.toLowerCase().includes(q));
		return q && create && !options.some((o) => o.label.toLowerCase() === q) ? [...found, create(query.trim())] : found;
	});

	$effect(() => {
		if (!el) return;
		at = place(anchor, el.offsetWidth, el.offsetHeight, innerWidth, innerHeight);
		el.querySelector('input')!.focus();
	});

	$effect(() => dismissOn(() => [el, owner], onclose));

	const checked = (id: string) => (Array.isArray(current) ? current.includes(id) : current === id);

	function pick(o: { value: T } | undefined) {
		if (!o) return;
		onpick(o.value);
		if (!multi) onclose();
	}

	// Linear's property picker: ↑/↓/Enter, a number picks directly
	function keydown(e: KeyboardEvent) {
		if (e.metaKey || e.ctrlKey) return;
		if (/^[1-9]$/.test(e.key) && shown[Number(e.key) - 1]) pick(shown[Number(e.key) - 1]);
		else if (e.key === 'ArrowDown' || e.key === 'ArrowUp') active = (active + (e.key === 'ArrowDown' ? 1 : -1) + shown.length) % Math.max(1, shown.length);
		else if (e.key === 'Enter') pick(shown[active]);
		else if (e.key === 'Escape') onclose();
		else return;
		e.preventDefault();
		e.stopPropagation();
	}
</script>

<div bind:this={el} class="fixed z-40 flex w-60 flex-col rounded-lg border bg-card text-text shadow-xl" style:left="{at.x}px" style:top="{at.y}px" role="dialog">
	<input class="h-9 border-b bg-transparent px-3 outline-none placeholder:text-text-faint max-md:h-11" {placeholder} bind:value={query} oninput={() => ((active = 0), onquery?.(query))} onkeydown={keydown} aria-label={placeholder} />
	<div class="flex max-h-72 flex-col overflow-y-auto p-1" role="listbox">
		{#each shown as o, i (o.id)}
			<button
				class="flex h-8 shrink-0 items-center gap-2.5 rounded-md px-2 text-left max-md:h-10 {i === active ? 'bg-hover' : ''}"
				role="option"
				aria-selected={checked(o.id)}
				tabindex="-1"
				onpointermove={() => (active = i)}
				onclick={() => pick(o)}
			>
				{@render icon?.(o.value)}
				<span class="flex-1 truncate">{o.label}</span>
				{#if checked(o.id)}<Check class="size-3.5 text-text-muted" />{/if}
				{#if i < 9}<span class="w-3 text-right text-[12px] text-text-faint tabular-nums">{i + 1}</span>{/if}
			</button>
		{:else}
			<p class="px-2 py-1.5 text-text-faint">No results</p>
		{/each}
	</div>
</div>
