<script lang="ts">
import { faRotateRight } from '@fortawesome/free-solid-svg-icons';
import { onMount } from 'svelte';
import Fa from 'svelte-fa';
import ProtocolClient from '../ProtocolClient';
import type { LocalModelStatus } from '../protocol';

let enabled = $state(true);
let model = $state('');
let status = $state<LocalModelStatus | null>(null);
let checking = $state(true);
let saving = $state(false);
let statusRequest = 0;

let statusInfo = $derived.by(() => {
	if (status === null) {
		return checking
			? { label: 'Checking local model status…', dot: 'bg-amber-400 animate-pulse' }
			: { label: 'George offline', dot: 'bg-slate-400' };
	}
	if (!status.ollama) return { label: 'Ollama offline', dot: 'bg-red-400' };
	if (!status.available) return { label: 'Model not installed', dot: 'bg-amber-400' };
	return { label: 'Ready', dot: 'bg-emerald-400 shadow-[0_0_6px_1px_rgba(52,211,153,0.4)]' };
});

let effectiveModel = $derived(
	status?.model ? (model === '' ? `Server default: ${status.model}` : status.model) : '',
);

async function refreshStatus() {
	const request = ++statusRequest;
	checking = true;
	try {
		const next = await ProtocolClient.getLocalModelStatus();
		if (request === statusRequest) status = next;
	} catch {
		if (request === statusRequest) status = null;
	} finally {
		if (request === statusRequest) checking = false;
	}
}

async function toggleEnabled() {
	const next = !enabled;
	enabled = next;
	saving = true;
	try {
		await ProtocolClient.setLocalModelEnabled(next);
	} catch {
		enabled = !next;
	} finally {
		saving = false;
	}
	await refreshStatus();
}

async function changeModel(event: Event) {
	const next = (event.currentTarget as HTMLSelectElement).value;
	const previous = model;
	if (next === previous) return;
	model = next;
	try {
		await ProtocolClient.setLocalModelName(next);
	} catch {
		model = previous;
		return;
	}
	await refreshStatus();
}

onMount(async () => {
	try {
		const settings = await ProtocolClient.getLocalModelSettings();
		enabled = settings.enabled !== false;
		model = settings.model ?? '';
	} catch {
		enabled = true;
		model = '';
	}
	await refreshStatus();
});
</script>

<section
	aria-label="Local model settings"
	aria-busy={checking || saving}
	class="shrink-0 border-t border-gray-100 px-5 py-3 dark:border-slate-800 dark:bg-slate-900/50"
>
	<div class="flex items-center justify-between gap-3">
		<div>
			<span class="text-sm font-semibold dark:text-slate-200">Local suggestions</span>
			<p class="text-xs text-slate-600 dark:text-slate-300!">On all enabled sites</p>
		</div>
		<button
			type="button"
			role="switch"
			disabled={saving}
			aria-checked={enabled}
			aria-label="Local suggestions"
			title={enabled ? 'Turn local suggestions off' : 'Turn local suggestions on'}
			class="relative h-6 w-11 shrink-0 cursor-pointer rounded-full transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary {enabled
				? 'bg-teal-700 dark:bg-teal-600!'
				: 'bg-gray-300 dark:bg-slate-700'}"
			onclick={toggleEnabled}
		>
			<span
				aria-hidden="true"
				class="absolute top-0.5 left-0.5 h-5 w-5 rounded-full bg-white shadow transition-transform {enabled
					? 'translate-x-5'
					: 'translate-x-0'}"
			></span>
		</button>
	</div>

	<div class="mt-2 flex items-end gap-2">
		<div class="min-w-0 flex-1">
			<label
				for="local-model-name"
				class="mb-1 block text-xs font-medium text-gray-600 dark:text-slate-300!"
			>
				Model
			</label>
			<select
				id="local-model-name"
				aria-describedby="local-model-status"
				value={model}
				onchange={changeModel}
				class="w-full rounded-md border border-gray-300 bg-white px-2 py-1.5 text-sm text-gray-900 transition-colors [color-scheme:light_dark] focus-visible:outline-2 focus-visible:outline-primary dark:border-slate-600! dark:bg-slate-900! dark:text-slate-100!"
			>
				<option value="">Server default</option>
				<option value="qwen3.5:2b">qwen3.5:2b</option>
				<option value="qwen3.5:4b">qwen3.5:4b</option>
				<option value="qwen3.5:4b-q8_0">qwen3.5:4b-q8_0</option>
				<option value="gemma4:e2b-it-qat">gemma4:e2b-it-qat</option>
			</select>
		</div>
		<button
			type="button"
			aria-label="Refresh local model status"
			title="Refresh local model status"
			disabled={checking}
			onclick={() => void refreshStatus()}
			class="flex h-9 w-9 shrink-0 cursor-pointer items-center justify-center rounded-md border border-gray-300 text-gray-600 transition-colors hover:bg-primary hover:text-black focus-visible:outline-2 focus-visible:outline-primary disabled:cursor-wait disabled:opacity-60 dark:border-slate-600! dark:text-slate-200! dark:hover:text-black!"
		>
			<span aria-hidden="true" class="inline-flex {checking ? 'animate-spin' : ''}">
				<Fa icon={faRotateRight} />
			</span>
		</button>
	</div>

	<p
		id="local-model-status"
		role="status"
		class="mt-2 flex items-start gap-2 text-xs text-gray-600 dark:text-slate-200!"
	>
		<span
			aria-hidden="true"
			class="mt-1 h-2 w-2 shrink-0 rounded-full {statusInfo.dot}"
		></span>
		<span class="min-w-0">
			<span class="font-medium">{statusInfo.label}</span>
			{#if effectiveModel}
				<span class="block truncate" title={effectiveModel}>{effectiveModel}</span>
			{/if}
		</span>
	</p>
</section>
