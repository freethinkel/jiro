<script lang="ts">
	import ChevronLeft from '@lucide/svelte/icons/chevron-left';
	import ChevronRight from '@lucide/svelte/icons/chevron-right';
	import Download from '@lucide/svelte/icons/download';
	import ExternalLink from '@lucide/svelte/icons/external-link';
	import X from '@lucide/svelte/icons/x';

	let { images, index = $bindable(), onclose }: { images: { src: string; name: string }[]; index: number; onclose: () => void } = $props();

	let dialog: HTMLDialogElement;
	// fitted to the screen, or at its own size (a click toggles), scrolled
	let zoomed = $state(false);
	const img = $derived(images[index]);
	const many = $derived(images.length > 1);

	// a modal <dialog>, its own dimmed and blurred background as tall as the screen (100vh: the top layer is fixed, which
	// the home-screen app cuts short, ::backdrop with it); focused itself, not its first button (a ring on Download). Esc closes it, focus stays inside, the page's own keys wait (they skip while a dialog is open)
	$effect(() => dialog.showModal());

	function go(d: number) {
		index = (index + d + images.length) % images.length;
		zoomed = false;
	}

	function keydown(e: KeyboardEvent) {
		if (e.key === 'ArrowLeft' && many) go(-1);
		else if (e.key === 'ArrowRight' && many) go(1);
	}

	const btn = 'grid size-9 place-items-center rounded-full text-white/70 hover:bg-white/10 hover:text-white';
</script>

<dialog
	bind:this={dialog}
	class="m-0 h-screen w-full max-h-none max-w-none bg-black/85 p-0 text-white outline-none backdrop-blur-sm backdrop:bg-transparent"
	aria-label={img.name}
	autofocus
	onclose={onclose}
	onkeydown={keydown}
>
	<div class="flex size-full flex-col safe-inset">
		<header class="flex h-14 shrink-0 items-center gap-3 px-4">
			<span class="min-w-0 truncate font-medium">{img.name}</span>
			{#if many}<span class="shrink-0 text-small whitespace-nowrap text-white/50 tabular-nums">{index + 1} / {images.length}</span>{/if}
			<span class="ml-auto"></span>
			<a class={btn} href={img.src} download={img.name} aria-label="Download" title="Download"><Download class="size-icon" /></a>
			<a class={btn} href={img.src} target="_blank" rel="noreferrer" aria-label="Open in a new tab" title="Open in a new tab"><ExternalLink class="size-icon" /></a>
			<button class={btn} aria-label="Close" title="Close (Esc)" onclick={() => dialog.close()}><X class="size-5" /></button>
		</header>

		<!-- a click beside the image closes, as on the backdrop -->
		<div class="relative flex min-h-0 flex-1 items-center justify-center" role="presentation" onclick={(e) => e.target === e.currentTarget && dialog.close()}>
			<div class="size-full overflow-auto {zoomed ? '' : 'flex items-center justify-center p-4 sm:px-20'}" role="presentation" onclick={(e) => e.target === e.currentTarget && dialog.close()}>
				{#key img.src}
					<!-- svelte-ignore a11y_click_events_have_key_events, a11y_no_noninteractive_element_interactions -->
					<img
						class="opacity-0 transition-opacity duration-200 select-none {zoomed ? 'max-w-none cursor-zoom-out' : 'max-h-full max-w-full cursor-zoom-in rounded-md object-contain shadow-2xl'}"
						src={img.src}
						alt={img.name}
						onload={(e) => e.currentTarget.classList.remove('opacity-0')}
						onclick={() => (zoomed = !zoomed)}
					/>
				{/key}
			</div>
			{#if many}
				<button class="{btn} absolute left-4 bg-black/40 max-sm:hidden" aria-label="Previous image" title="Previous (←)" onclick={() => go(-1)}><ChevronLeft class="size-5" /></button>
				<button class="{btn} absolute right-4 bg-black/40 max-sm:hidden" aria-label="Next image" title="Next (→)" onclick={() => go(1)}><ChevronRight class="size-5" /></button>
			{/if}
		</div>

		{#if many}
			<nav class="flex h-20 shrink-0 items-center justify-center gap-2 overflow-x-auto px-4" aria-label="Images">
				{#each images as im, n (im.src)}
					<button
						class="size-12 shrink-0 overflow-hidden rounded-md border-2 transition {n === index ? 'border-white' : 'border-transparent opacity-50 hover:opacity-100'}"
						aria-label={im.name}
						aria-current={n === index}
						onclick={() => ((index = n), (zoomed = false))}
					>
						<img class="size-full object-cover" src={im.src} alt="" loading="lazy" />
					</button>
				{/each}
			</nav>
		{/if}
	</div>
</dialog>
