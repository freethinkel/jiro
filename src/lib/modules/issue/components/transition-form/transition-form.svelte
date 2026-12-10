<script lang="ts">
	// A transition Jira won't make until its screen's fields are filled ("Done" wants a resolution): the fields, then
	// the move again with them. What is asked is the model's (`asking`); every way of changing a status ends up here.
	import { asking } from '#lib/modules/issue/model/index.ts';
	import { FieldForm } from '#lib/modules/issue/components/field-form/index.ts';

	let dialog = $state<HTMLDialogElement>();
	let form = $state<ReturnType<typeof FieldForm>>();

	$effect(() => {
		dialog?.showModal();
	});

	function submit(e: Event) {
		e.preventDefault();
		if (form) $asking?.answer(form.body());
	}
</script>

{#if $asking}
	<!-- a form per question: the next issue's starts empty -->
	{#key $asking}
		<dialog
			bind:this={dialog}
			class="m-auto w-110 max-w-[calc(100vw-2rem)] flex-col rounded-xl border bg-surface p-0 text-text shadow-2xl backdrop:bg-black/30 open:flex"
			aria-label="Move {$asking.key} to {$asking.to}"
			onclose={() => $asking?.answer(null)}
		>
			<form class="flex flex-col" onsubmit={submit}>
				<div class="px-4 pt-3">
					<h2 class="font-medium">Move {$asking.key} to {$asking.to}</h2>
					<p class="text-small text-text-faint">Jira wants this filled in first.</p>
				</div>
				<FieldForm bind:this={form} fields={$asking.fields} prefix="move" class="px-4 py-3" />
				<div class="flex items-center justify-end gap-3 border-t px-4 py-2.5">
					<button type="button" class="h-control rounded-md border px-3 hover:bg-hover" onclick={() => dialog?.close()}>Cancel</button>
					<button class="h-control rounded-md bg-accent px-3 text-on-accent hover:opacity-90">Move</button>
				</div>
			</form>
		</dialog>
	{/key}
{/if}
