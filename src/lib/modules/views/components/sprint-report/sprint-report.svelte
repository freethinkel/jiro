<script lang="ts">
	import { sprintReport, sprints, velocity, type ReportIssue, type Velocity } from '#lib/modules/views/model/index.ts';

	// A Scrum board's sprint report, as Jira's: a sprint's burndown and its issues done, not and taken out; and the
	// velocity of its last completed sprints. Asked of Jira when shown
	let { board, onopen }: { board: number; onopen: (key: string) => void } = $props();

	let closed = $state<Velocity[] | null>(null);
	let velocityError = $state('');
	$effect(() => {
		const b = board;
		closed = null;
		velocity(b).then((v) => (closed = v), (e) => (velocityError = (e as Error).message));
	});
	const active = $derived(($sprints[board] ?? []).filter((s) => s.state === 'active'));
	let picked = $state<number | null>(null);
	const chosen = $derived(picked ?? active[0]?.id ?? closed?.at(-1)?.id ?? null);
	const report = $derived(chosen === null ? null : sprintReport(board, chosen));

	const day = (at: number) => new Date(at).toLocaleDateString(undefined, { month: 'short', day: 'numeric' });
	const num = (n: number) => String(+n.toFixed(1));
	const sum = (list: ReportIssue[], unit: string | null) => (unit ? num(list.reduce((n, i) => n + (i.estimate ?? 0), 0)) : `${list.length} ${list.length === 1 ? 'issue' : 'issues'}`);
	const last = $derived((closed ?? []).slice(-7));
	const peak = $derived(Math.max(1, ...last.flatMap((v) => [v.committed, v.completed])));
	const average = $derived(last.length ? last.reduce((n, v) => n + v.completed, 0) / last.length : 0);
</script>

{#snippet issues(title: string, list: ReportIssue[], unit: string | null)}
	<div class="flex min-w-0 flex-col">
		<h4 class="flex items-baseline gap-2 px-1 pb-1 text-small text-text-muted">{title}<span class="ml-auto text-text-faint tabular-nums">{sum(list, unit)}</span></h4>
		<div class="flex max-h-[calc(8*var(--h-row))] flex-col overflow-x-hidden overflow-y-auto">
			{#each list as i (i.key)}
				<button class="flex h-row w-full min-w-0 shrink-0 items-center gap-2 rounded-md px-1 text-left hover:bg-hover" data-report-issue={i.key} onclick={() => onopen(i.key)}>
					<span class="shrink-0 text-text-muted tabular-nums">{i.key}</span>
					<span class="min-w-0 flex-1 truncate">{i.summary}</span>
					{#if i.added}<span class="shrink-0 text-small text-warning" title="Added after the sprint started">added</span>{/if}
					<span class="shrink-0 truncate text-small text-text-faint max-xl:hidden">{i.status}</span>
					{#if unit}<span class="w-6 shrink-0 text-right text-small text-text-muted tabular-nums">{i.estimate === null ? '–' : num(i.estimate)}</span>{/if}
				</button>
			{:else}
				<p class="px-1 text-text-faint">None</p>
			{/each}
		</div>
	</div>
{/snippet}

<section class="flex min-w-0 flex-col gap-3 rounded-lg border bg-card p-3" aria-label="Sprint report">
	<div class="flex flex-wrap items-center gap-x-3 gap-y-2">
		<h3 class="font-medium">Sprint report</h3>
		{#if chosen !== null}
			<select class="h-control max-w-60 rounded-md border bg-card pl-2 text-text hover:bg-hover" aria-label="Sprint" value={chosen} onchange={(e) => (picked = +e.currentTarget.value)}>
				{#each active as s (s.id)}<option value={s.id}>{s.name} · active</option>{/each}
				{#each [...(closed ?? [])].reverse() as s (s.id)}<option value={s.id}>{s.name}</option>{/each}
			</select>
		{/if}
	</div>
	{#if chosen === null}
		<p class="text-text-faint">{velocityError || (closed ? 'No sprint has started on this board yet.' : 'Loading…')}</p>
	{:else}
		{#await report}
			<p class="text-text-faint">Loading…</p>
		{:then r}
			{#if r}
				{@const to = Math.max(r.end, r.done ?? Math.min(Date.now(), r.end), r.burn.at(-1)!.at)}
				{@const top = Math.max(1, ...r.burn.map((b) => b.left))}
				{@const x = (at: number) => ((at - r.start) / Math.max(1, to - r.start)) * 100}
				{@const y = (left: number) => 100 - (left / top) * 100}
				{@const until = r.done ?? Math.min(Date.now(), to)}
				<p class="text-small text-text-muted">
					{day(r.start)} – {day(r.end)}{r.done ? ` · completed ${day(r.done)}` : ''} · {r.unit ?? 'issues'} left{#if r.goal}<br /><span class="text-text">{r.goal}</span>{/if}
				</p>
				<div class="relative h-40 border-b border-l">
					<span class="absolute -top-0.5 left-1 z-[1] bg-card px-0.5 text-tiny text-text-faint tabular-nums">{num(top)}</span>
					<svg class="size-full overflow-visible" viewBox="0 0 100 100" preserveAspectRatio="none" role="img" aria-label="Burndown: {num(r.burn[0].left)} at the start, {num(r.burn.at(-1)!.left)} left">
						<!-- the guideline: from what was in at the start to nothing at the planned end -->
						<line x1="0" y1={y(r.burn[0].left)} x2={x(r.end)} y2="100" stroke="var(--text-faint)" stroke-dasharray="4 3" vector-effect="non-scaling-stroke" />
						<path d="M0 {y(r.burn[0].left)} {r.burn.map((b) => `H${x(b.at)} V${y(b.left)}`).join(' ')} H{x(until)}" fill="none" stroke="var(--danger)" stroke-width="2" vector-effect="non-scaling-stroke" />
					</svg>
				</div>
				<div class="-mt-2 flex justify-between text-tiny text-text-faint"><span>{day(r.start)}</span><span>{day(to)}</span></div>
				<div class="grid grid-cols-3 gap-4 max-lg:grid-cols-1">
					{@render issues('Completed', r.completed, r.unit)}
					{@render issues('Not completed', r.open, r.unit)}
					{@render issues('Removed from the sprint', r.removed, r.unit)}
				</div>
			{/if}
		{:catch e}
			<p class="text-danger">{(e as Error).message}</p>
		{/await}
	{/if}
</section>

{#if last.length}
	<section class="flex min-w-0 flex-col gap-3 rounded-lg border bg-card p-3" aria-label="Velocity">
		<div class="flex flex-wrap items-center justify-between gap-2">
			<h3 class="font-medium">Velocity <span class="font-normal text-text-faint">{num(average)} a sprint on average</span></h3>
			<span class="flex gap-3 text-small text-text-muted">
				<span class="flex items-center gap-1.5"><span class="size-2 rounded-sm bg-[var(--st-new)]"></span>Committed</span>
				<span class="flex items-center gap-1.5"><span class="size-2 rounded-sm bg-[var(--st-done)]"></span>Completed</span>
			</span>
		</div>
		<div class="relative flex h-32 items-end gap-2 border-b">
			<span class="absolute top-0 left-0 text-tiny text-text-faint tabular-nums">{num(peak)}</span>
			{#each last as v (v.id)}
				<div class="flex h-full flex-1 items-end justify-center gap-[2px] hover:bg-hover" data-tip="{v.name}: {num(v.committed)} committed, {num(v.completed)} completed">
					<span class="w-[min(1rem,35%)] rounded-t-sm bg-[var(--st-new)]" style:height="{(v.committed / peak) * 100}%"></span>
					<span class="w-[min(1rem,35%)] rounded-t-sm bg-[var(--st-done)]" style:height="{(v.completed / peak) * 100}%"></span>
				</div>
			{/each}
		</div>
		<div class="-mt-2 flex gap-2 text-tiny text-text-faint">
			{#each last as v (v.id)}<span class="min-w-0 flex-1 truncate text-center">{v.name}</span>{/each}
		</div>
	</section>
{/if}
