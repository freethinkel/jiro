<script lang="ts">
	import type { Kind, Me } from '#lib/shared/jira/api.ts';
	import { lastSite, signIn } from '#lib/modules/app/model/index.ts';

	// one more site: the one shown is still there to go back to
	const adding = !!lastSite.get();

	let kind = $state<Kind>('cloud');
	let site = $state('');
	let email = $state('');
	let token = $state('');
	let error = $state('');
	let busy = $state(false);

	async function submit(e: SubmitEvent) {
		e.preventDefault();
		busy = true;
		error = '';
		try {
			const res = await fetch('/api/login', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ kind, site, email, token }) });
			const data: any = await res.json();
			if (!res.ok) throw new Error(data.error);
			// replaces the page: Back from the app mustn't land on it
			await signIn(data as Me);
		} catch (e) {
			error = (e as Error).message;
		} finally {
			busy = false;
		}
	}

	const field = 'h-9 rounded-md border bg-card px-3 text-text outline-none placeholder:text-text-faint focus:border-accent';
</script>

<div class="grid h-full place-items-center bg-sidebar p-4">
	<form class="flex w-full max-w-sm flex-col gap-3 rounded-xl border bg-surface p-6 shadow-sm" onsubmit={submit}>
		<div class="mb-2 flex items-center gap-2">
			<span class="grid size-6 place-items-center rounded-md bg-accent text-[12px] font-semibold text-white">j</span>
			<h1 class="text-[15px] font-medium">{adding ? 'Add a Jira site' : 'Sign in to Jira'}</h1>
			{#if adding}<a class="ml-auto text-[12px] text-text-muted hover:text-text" href="/">Cancel</a>{/if}
		</div>

		<div class="flex gap-0.5 rounded-md border p-0.5">
			{#each [['cloud', 'Cloud'], ['server', 'Server / Data Center']] as [k, label] (k)}
				<button type="button" class="h-7 flex-1 rounded text-[12px] {kind === k ? 'bg-selected text-text' : 'text-text-muted hover:text-text'}" aria-pressed={kind === k} onclick={() => (kind = k as Kind)}>{label}</button>
			{/each}
		</div>

		<input class={field} type="url" placeholder={kind === 'cloud' ? 'https://acme.atlassian.net' : 'https://jira.acme.com'} bind:value={site} required autocomplete="url" />
		{#if kind === 'cloud'}
			<input class={field} type="email" placeholder="Email" bind:value={email} required autocomplete="username" />
		{/if}
		<input class={field} type="password" placeholder={kind === 'cloud' ? 'API token' : 'Personal access token'} bind:value={token} required autocomplete="current-password" />
		<p class="text-[12px] text-text-faint">
			{#if kind === 'cloud'}
				Create one at <a class="text-accent hover:underline" href="https://id.atlassian.com/manage-profile/security/api-tokens" target="_blank" rel="noreferrer">id.atlassian.com</a>.
			{:else}
				Jira › Profile › Personal Access Tokens.
			{/if}
			Jiro keeps it in an httpOnly cookie and sends it only to Jira.
		</p>

		{#if error}<p class="text-[12px] text-danger">{error}</p>{/if}
		<button class="h-9 rounded-md bg-accent text-white hover:brightness-110 disabled:opacity-60" disabled={busy}>{busy ? 'Checking…' : 'Sign in'}</button>
	</form>
</div>
