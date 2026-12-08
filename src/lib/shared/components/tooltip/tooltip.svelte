<script lang="ts">
	// One tooltip for the whole app, quicker than the browser's: an element's `title` (or `data-tip`), or the full text of a
	// `.truncate` that is cut short. Mouse only: a tap shows nothing.
	let tip = $state<{ text: string; x: number; y: number; above: boolean } | null>(null);
	let at: Element | null = null;
	let timer: ReturnType<typeof setTimeout> | undefined;

	/** The nearest element under the pointer with something to say, and what. */
	function find(t: Element | null): [Element, string] | null {
		for (let n = t; n && n !== document.body; n = n.parentElement) {
			const title = n.getAttribute('title');
			if (title) {
				// moved aside, so the browser's own tooltip doesn't show as well; an icon button keeps it as its name
				if (!n.hasAttribute('aria-label') && !n.textContent?.trim()) n.setAttribute('aria-label', title);
				n.setAttribute('data-tip', title);
				n.removeAttribute('title');
			}
			const said = n.getAttribute('data-tip');
			if (said) return [n, said];
			if (n.classList.contains('truncate') && n.scrollWidth > n.clientWidth) return [n, n.textContent!.trim()];
		}
		return null;
	}

	function hide() {
		clearTimeout(timer);
		tip = null;
		at = null;
	}

	function over(e: PointerEvent) {
		if (e.pointerType !== 'mouse') return;
		const found = find(e.target as Element);
		if (found?.[0] === at) return;
		const shown = !!tip;
		hide();
		if (!found) return;
		const [el, text] = found;
		at = el;
		// one tooltip already up: the next one at once, as in a menu bar
		const wait = shown ? 0 : 400;
		timer = setTimeout(() => {
			const r = el.getBoundingClientRect();
			const above = r.bottom + 40 > innerHeight;
			tip = { text, x: Math.min(Math.max(r.left + r.width / 2, 120), innerWidth - 120), y: above ? r.top - 6 : r.bottom + 6, above };
		}, wait);
	}
</script>

<svelte:document onpointerover={over} onpointerdown={hide} onkeydown={hide} onscrollcapture={hide} />

{#if tip}
	<div
		class="pointer-events-none fixed z-[100] max-w-60 -translate-x-1/2 rounded-md border bg-card px-2 py-1 text-[0.75rem] break-words text-text shadow-lg {tip.above ? '-translate-y-full' : ''}"
		style:left="{tip.x}px"
		style:top="{tip.y}px"
		role="tooltip"
	>
		{tip.text}
	</div>
{/if}
