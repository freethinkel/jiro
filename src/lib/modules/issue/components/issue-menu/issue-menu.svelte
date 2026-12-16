<script lang="ts">
	import CircleCheck from '@lucide/svelte/icons/circle-check';
	import CircleDashed from '@lucide/svelte/icons/circle-dashed';
	import Copy from '@lucide/svelte/icons/copy';
	import CopyPlus from '@lucide/svelte/icons/copy-plus';
	import Flag from '@lucide/svelte/icons/flag';
	import FlagOff from '@lucide/svelte/icons/flag-off';
	import Trash2 from '@lucide/svelte/icons/trash-2';
	import ExternalLink from '@lucide/svelte/icons/external-link';
	import Eye from '@lucide/svelte/icons/eye';
	import Link from '@lucide/svelte/icons/link';
	import SquareArrowOutUpRight from '@lucide/svelte/icons/square-arrow-out-up-right';
	import UserMinus from '@lucide/svelte/icons/user-minus';
	import UserPlus from '@lucide/svelte/icons/user-plus';
	import { assign, deleteIssue, flag, flagField } from '#lib/modules/issue/model/index.ts';
	import { me } from '#lib/modules/session/model/session.model.ts';
	import { Picker } from '#lib/shared/components/picker/index.ts';
	import type { Box } from '#lib/shared/helpers/ui.ts';
	import type { Issue } from '#lib/shared/jira/api.ts';

	// a row's or card's right-click menu: its actions at the pointer
	let {
		anchor,
		owner,
		issue,
		onopen,
		onlook,
		onmark,
		marked = false,
		onstatus,
		oncopy,
		onclone,
		ondeleted,
		onerror,
		onclose
	}: {
		anchor: Box;
		owner: Element;
		issue: Issue;
		onopen: (key: string) => void;
		/** None on a phone, where a look is the issue opened. */
		onlook?: (key: string) => void;
		/** Marks the row for a change to several, or unmarks it: a touch screen's ⌘-click. */
		onmark?: (key: string) => void;
		marked?: boolean;
		/** The status picker, where this menu was. */
		onstatus: () => void;
		/** Copies the text and says so. */
		oncopy: (text: string) => void;
		/** The new-issue form, filled from this one. */
		onclone: (issue: Issue) => void;
		/** It was deleted in Jira: whatever showed it goes. */
		ondeleted?: (key: string) => void;
		onerror: (e: unknown) => void;
		onclose: () => void;
	} = $props();

	type Item = { label: string; Icon: typeof Copy; run: () => void };
	const link = $derived(`${$me?.site}/browse/${issue.key}`);
	const mine = $derived(!!$me && issue.assignee?.id === $me.user.id);
	// its sub-tasks go with it; an epic's issues stay
	const subs = $derived(issue.subtasks?.filter((s) => /sub-?task/i.test(s.type)).length ?? 0);
	function remove() {
		const { key } = issue;
		if (!confirm(`Delete ${key}${subs ? ` and its ${subs} sub-task${subs > 1 ? 's' : ''}` : ''}? This can’t be undone.`)) return;
		// taken now: the menu is gone by the time Jira answers, and its props with it
		const [done, failed] = [ondeleted, onerror];
		deleteIssue(key).then(() => done?.(key), failed);
	}
	const items = $derived<Item[]>([
		{ label: 'Open', Icon: SquareArrowOutUpRight, run: () => onopen(issue.key) },
		...(onlook ? [{ label: 'Quick look', Icon: Eye, run: () => onlook(issue.key) }] : []),
		...(onmark ? [{ label: marked ? 'Unmark' : 'Mark for a bulk change', Icon: CircleCheck, run: () => onmark(issue.key) }] : []),
		{ label: 'Change status…', Icon: CircleDashed, run: onstatus },
		{ label: mine ? 'Unassign' : 'Assign to me', Icon: mine ? UserMinus : UserPlus, run: () => assign(issue.key, mine ? null : $me!.user).catch(onerror) },
		// where the site has Jira Software's Flagged field
		...($flagField ? [{ label: issue.flagged ? 'Remove flag' : 'Flag', Icon: issue.flagged ? FlagOff : Flag, run: () => flag(issue.key, !issue.flagged).catch(onerror) }] : []),
		{ label: 'Clone…', Icon: CopyPlus, run: () => onclone(issue) },
		{ label: 'Copy link', Icon: Link, run: () => oncopy(link) },
		{ label: `Copy ${issue.key}`, Icon: Copy, run: () => oncopy(issue.key) },
		{ label: 'Open in Jira', Icon: ExternalLink, run: () => window.open(link, '_blank') },
		{ label: 'Delete…', Icon: Trash2, run: remove }
	]);
</script>

<Picker {anchor} {owner} menu options={items.map((a) => ({ id: a.label, label: a.label, value: a }))} placeholder="{issue.key}…" onpick={(a: Item) => a.run()} {onclose}>
	{#snippet icon(a: Item)}<a.Icon class="size-icon-sm text-text-muted" />{/snippet}
</Picker>
