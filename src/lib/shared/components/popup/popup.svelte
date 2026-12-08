<script lang="ts">
	import type { Snippet } from 'svelte';
	import type { Box } from '#lib/shared/helpers/ui.ts';

	// A popup at a box on screen (an element's, the caret's, the pointer's), placed by CSS anchor positioning: the box is
	// an invisible anchor, and the browser flips the popup above or leftwards when it doesn't fit (`anchored` in app.css).
	let {
		anchor,
		el = $bindable(),
		class: cls = '',
		/** `tip`: centred under the box, as a tooltip. */
		tip = false,
		children,
		...rest
	}: { anchor: Box; el?: HTMLElement; class?: string; tip?: boolean; children: Snippet; [attr: string]: unknown } = $props();

	const id = $props.id();
	const name = `--${id}`;
</script>

<span class="pointer-events-none fixed" style:left="{anchor.left}px" style:top="{anchor.top}px" style:width="{anchor.right - anchor.left}px" style:height="{anchor.bottom - anchor.top}px" style:anchor-name={name}></span>
<div bind:this={el} class="{tip ? 'anchored-tip' : 'anchored'} {cls}" style:position-anchor={name} {...rest}>
	{@render children()}
</div>
