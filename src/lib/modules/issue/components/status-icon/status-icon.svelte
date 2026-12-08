<script lang="ts">
	import type { Cat } from '#lib/shared/jira/api.ts';

	let { cat, name = '' }: { cat: Cat; name?: string } = $props();

	const COLOR: Record<Cat, string> = { new: 'var(--st-new)', indeterminate: 'var(--st-progress)', done: 'var(--st-done)' };
</script>

<!-- a ring for To do, half filled for In progress, a filled check for Done -->
<!-- data-tip: its name in Tooltip.svelte's tooltip -->
<svg class="size-icon-sm shrink-0" viewBox="0 0 14 14" role="img" aria-label={name} data-tip={name || undefined}>
	{#if cat === 'done'}
		<circle cx="7" cy="7" r="6.5" fill={COLOR[cat]} />
		<path d="m4.4 7.2 1.8 1.8 3.4-3.6" fill="none" stroke="var(--card)" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round" />
	{:else}
		<circle cx="7" cy="7" r="5.75" fill="none" stroke={COLOR[cat]} stroke-width="1.5" />
		{#if cat === 'indeterminate'}<path d="M7 3.5a3.5 3.5 0 0 1 0 7z" fill={COLOR[cat]} />{/if}
	{/if}
</svg>
