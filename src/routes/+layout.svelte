<script lang="ts">
	import '../app.css';
	import { beforeNavigate } from '$app/navigation';
	import { updated } from '$app/state';
	import favicon from '#lib/assets/favicon.svg';
	import { Tooltip } from '#lib/shared/components/tooltip/index.ts';
	import type { LayoutProps } from './$types';

	let { children }: LayoutProps = $props();

	// a deploy while the tab stayed open (SvelteKit notices on coming back to the tab, and hourly): the next move to
	// another view or issue loads the new app, instead of the old one going on writing the cache its old way
	beforeNavigate(({ willUnload, to }) => {
		if (updated.current && !willUnload && to?.url) location.href = to.url.href;
	});
</script>

<svelte:head>
	<link rel="icon" href={favicon} />
</svelte:head>

{@render children()}
<Tooltip />
