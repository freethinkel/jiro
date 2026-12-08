<script lang="ts">
	import { me } from '#lib/modules/session/model/index.ts';
	import { proxied } from '#lib/shared/helpers/ui.ts';

	// Jira's icon of a type (under /rest/: through the proxy) or a priority (a public image); nothing when it fails
	let { url, title }: { url?: string; title: string } = $props();
	let broken = $state(false);
	const src = $derived(url ? (proxied(url, $me?.site) ?? url) : null);
</script>

{#if src && !broken}<img class="size-4 shrink-0" {src} alt={title} {title} loading="lazy" onerror={() => (broken = true)} />{/if}
