<script lang="ts">
	import CircleCheck from '@lucide/svelte/icons/circle-check';
	import CircleX from '@lucide/svelte/icons/circle-x';
	import LoaderCircle from '@lucide/svelte/icons/loader-circle';
	import CircleDashed from '@lucide/svelte/icons/circle-dashed';
	import CircleSlash from '@lucide/svelte/icons/circle-slash';
	import GitMerge from '@lucide/svelte/icons/git-merge';
	import GitPullRequestClosed from '@lucide/svelte/icons/git-pull-request-closed';
	import { connectGitlab, loadMr, mrs } from '#lib/modules/issue/model/index.ts';

	/** `issue`: the key it is for. `compact`: the pipeline's icon only, for a row; asking GitLab is then the list's call. */
	let { url, issue, compact = false }: { url: string; issue?: string; compact?: boolean } = $props();

	$effect(() => {
		if (!compact) loadMr(url, issue);
	});

	const s = $derived($mrs[url]);
	const mr = $derived(s && 'state' in s ? s : null);

	// GitLab's pipeline statuses by what they mean here
	const RUNNING = ['running'];
	const WAITING = ['created', 'pending', 'preparing', 'waiting_for_resource', 'scheduled', 'waiting_for_callback'];

	let connecting = $state(false);
	let token = $state('');
	let failure = $state('');
	// the server checks the token with GitLab first: a second or two
	let checking = $state(false);
	async function connect(e: SubmitEvent) {
		e.preventDefault();
		failure = '';
		checking = true;
		try {
			await connectGitlab(url, token);
			connecting = false;
			token = '';
		} catch (err) {
			failure = (err as Error).message;
		} finally {
			checking = false;
		}
	}
</script>

{#snippet pipeline(status: string)}
	{#if status === 'success'}<CircleCheck class="size-3.5 text-success" />
	{:else if status === 'failed'}<CircleX class="size-3.5 text-danger" />
	{:else if RUNNING.includes(status)}<LoaderCircle class="size-3.5 animate-spin text-warning" />
	{:else if WAITING.includes(status)}<CircleDashed class="size-3.5 text-warning" />
	{:else}<CircleSlash class="size-3.5 text-text-faint" />{/if}
{/snippet}

{#if compact}
	{#if mr?.pipeline}<span class="grid shrink-0 place-items-center" title="Pipeline: {mr.pipeline}{mr.job ? ` in ${mr.job.name}` : ''}" data-pipeline={mr.pipeline}>{@render pipeline(mr.pipeline)}</span>{/if}
{:else if mr}
	<span class="inline-flex items-center gap-1.5 text-[0.75rem] text-text-muted">
		{#if mr.pipeline}
			<a class="inline-flex items-center gap-1 hover:text-text" href={mr.pipelineUrl} target="_blank" rel="noreferrer" title="Pipeline: {mr.pipeline}" data-pipeline={mr.pipeline} onclick={(e) => e.stopPropagation()}>
				{@render pipeline(mr.pipeline)}{mr.pipeline}
			</a>
			<!-- the job that failed: straight to its log -->
			{#if mr.job}<a class="truncate text-danger hover:underline" href={mr.job.url} target="_blank" rel="noreferrer" title="Failed job: {mr.job.name}" onclick={(e) => e.stopPropagation()}>{mr.job.name}</a>{/if}
		{/if}
		{#if mr.state === 'merged'}<span class="inline-flex items-center gap-1"><GitMerge class="size-3.5 text-merged" />merged</span>
		{:else if mr.state === 'closed'}<span class="inline-flex items-center gap-1"><GitPullRequestClosed class="size-3.5 text-danger" />closed</span>{/if}
	</span>
{:else if s && 'token' in s}
	{#if connecting}
		<!-- inside the field's edit button: its clicks and keys stay here -->
		<!-- svelte-ignore a11y_no_noninteractive_element_interactions -->
		<form class="flex flex-col gap-1.5 text-[0.75rem]" onsubmit={connect} onclick={(e) => e.stopPropagation()} onkeydown={(e) => e.stopPropagation()}>
			<span class="text-text-muted">
				A GitLab token with <code>read_api</code> shows its pipelines:
				<a class="text-link hover:underline" href="https://{s.token}/-/user_settings/personal_access_tokens?name=Jiro&scopes=read_api" target="_blank" rel="noreferrer">create one on {s.token}</a>.
			</span>
			<span class="flex gap-1.5">
				<input class="h-7 min-w-0 flex-1 rounded-md border max-md:h-10 bg-card px-2 outline-none focus:border-accent" type="password" placeholder="GitLab token" aria-label="GitLab token" bind:value={token} required />
				<button class="h-7 rounded-md border px-2 hover:bg-hover disabled:opacity-60" disabled={checking}>{checking ? 'Checking…' : 'Save'}</button>
			</span>
			{#if failure}<span class="text-danger">{failure}</span>{/if}
		</form>
	{:else}
		<button class="text-[0.75rem] text-text-faint hover:text-text hover:underline" onclick={(e) => (e.stopPropagation(), (connecting = true))}>Show pipeline: connect GitLab</button>
	{/if}
{:else if s && 'error' in s}
	<span class="text-[0.75rem] text-text-faint" title={s.error}>No pipeline: {s.error}</span>
{/if}
