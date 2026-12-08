<script lang="ts">
	import { me } from '#lib/modules/session/model/index.ts';
	import { color, proxied } from '#lib/shared/helpers/ui.ts';

	// Jira's project icon; a coloured square when there is none or it fails to load
	let { name, avatar }: { name: string; avatar?: string } = $props();
	let broken = $state(false);
	const src = $derived(proxied(avatar, $me?.site));
</script>

{#if src && !broken}
	<img class="size-4 shrink-0 rounded-[0.1875rem]" {src} alt="" loading="lazy" onerror={() => (broken = true)} />
{:else}
	<span class="mx-[0.1875rem] size-2.5 shrink-0 rounded-sm" style:background-color={color(name)}></span>
{/if}
