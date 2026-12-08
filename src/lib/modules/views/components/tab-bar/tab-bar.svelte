<script lang="ts">
	import Inbox from '@lucide/svelte/icons/inbox';
	import CircleUser from '@lucide/svelte/icons/circle-user';
	import Clock from '@lucide/svelte/icons/clock';
	import Search from '@lucide/svelte/icons/search';
	import SquarePen from '@lucide/svelte/icons/square-pen';
	import { fillInbox, INBOX, sync, unreadInbox } from '#lib/modules/views/model/index.ts';
	import { InboxList } from '#lib/modules/views/components/inbox-list/index.ts';
	import { Sheet } from '#lib/shared/components/sheet/index.ts';

	// a phone's way around, as Linear's iOS tab bar: the views used every day, Inbox in a sheet, New issue apart.
	// The rest (custom views, boards, projects) stays in the menu
	let { current, onpick, onissue, onnew }: { current: string; onpick: (id: string) => void; /** An issue picked in Inbox. */ onissue: (key: string) => void; onnew: () => void } = $props();

	let inbox = $state(false);
	function openInbox() {
		inbox = true;
		sync(INBOX, true).then(fillInbox);
	}
	const TABS = [
		{ id: 'mine', label: 'My issues', icon: CircleUser },
		{ id: 'recent', label: 'Recently updated', icon: Clock },
		{ id: 'search', label: 'Search', icon: Search }
	];
	const tab = 'relative grid h-control flex-1 place-items-center rounded-full';
</script>

<!-- floats over the list, clear of the home indicator; the list pads its end by --tab-bar -->
<nav class="absolute inset-x-4 bottom-[max(0.75rem,calc(var(--page-bottom)-0.5rem))] z-[5] flex items-center gap-3" aria-label="Tabs">
	<div class="glass flex h-[calc(var(--h-control)+0.5rem)] flex-1 items-center rounded-full p-1">
		<button class="{tab} text-text-muted" aria-label="Inbox" onclick={openInbox}>
			<Inbox class="size-icon" />
			{#if $unreadInbox.length}<span class="absolute top-2 left-[calc(50%+0.375rem)] size-2 rounded-full bg-accent ring-2 ring-raised"></span>{/if}
		</button>
		{#each TABS as t (t.id)}
			<button class="{tab} {current === t.id ? 'bg-selected text-text' : 'text-text-muted'}" aria-label={t.label} aria-current={current === t.id ? 'page' : undefined} onclick={() => onpick(t.id)}>
				<t.icon class="size-icon" />
			</button>
		{/each}
	</div>
	<button class="glass grid size-[calc(var(--h-control)+0.5rem)] shrink-0 place-items-center rounded-full text-text" aria-label="New issue" onclick={onnew}><SquarePen class="size-icon" /></button>
</nav>

<Sheet open={inbox} onclose={() => (inbox = false)}>
	<InboxList selected={null} onselect={(k) => ((inbox = false), onissue(k))} />
</Sheet>
