<script lang="ts">
	import '@fontsource-variable/inter/opsz.css';
	import '../app.css';
	import favicon from '#lib/assets/favicon.svg';
	import { Tooltip } from '#lib/shared/components/tooltip/index.ts';
	import type { LayoutProps } from './$types';

	let { children }: LayoutProps = $props();
</script>

<svelte:head>
	<link rel="icon" href={favicon} />
</svelte:head>

{@render children()}
<Tooltip />
