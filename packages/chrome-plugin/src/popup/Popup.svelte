<script lang="ts">
import { faGear, faPowerOff } from '@fortawesome/free-solid-svg-icons';
import { onMount } from 'svelte';
import Fa from 'svelte-fa';
import logo from '/logo.png';
import ProtocolClient from '../ProtocolClient';
import LocalModel from './LocalModel.svelte';

const version = chrome.runtime.getManifest().version;
let domain = $state('');
let enabled = $state(false);
let busy = $state(true);

onMount(async () => {
	const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
	if (tab?.url && /^https?:/.test(tab.url)) {
		domain = new URL(tab.url).hostname.replace(/^www\./, '');
		enabled = await ProtocolClient.getDomainEnabled(domain);
	}
	busy = false;
});

async function toggleSite() {
	busy = true;
	try {
		await ProtocolClient.setDomainEnabled(domain, !enabled);
		enabled = !enabled;
	} finally {
		busy = false;
	}
}
</script>

<main class="font-sans text-slate-900 dark:text-slate-100">
	<header class="flex items-center gap-2.5 px-5 pt-4 pb-3">
		<img src={logo} alt="" class="size-8" />
		<span class="text-xl font-bold tracking-tight">George</span>
		<span class="text-xs tabular-nums text-slate-500 dark:text-slate-400!">{version}</span>
		<button
			type="button"
			class="ml-auto flex cursor-pointer items-center gap-1.5 rounded-md px-2 py-1.5 text-xs font-medium text-slate-600 hover:bg-slate-100 dark:text-slate-200! dark:hover:bg-slate-800"
			onclick={() => chrome.runtime.openOptionsPage()}
		>
			<Fa icon={faGear} />
			Settings
		</button>
	</header>
	<section class="mx-5 mb-4 flex items-center gap-3 rounded-xl p-3.5 {enabled ? 'bg-teal-50 dark:bg-teal-950!' : 'bg-slate-100 dark:bg-slate-800!'}">
		<button
			type="button"
			class="flex size-11 shrink-0 cursor-pointer items-center justify-center rounded-full text-lg text-white shadow-sm disabled:cursor-default {enabled ? 'bg-teal-700 hover:bg-teal-800' : 'bg-slate-500 hover:bg-slate-600'}"
			aria-label="Turn George {enabled ? 'off on' : 'on for'} {domain || 'this page'}"
			aria-pressed={enabled}
			disabled={busy || !domain}
			onclick={toggleSite}
		>
			<Fa icon={faPowerOff} />
		</button>
		<div class="min-w-0">
			<div class="text-sm font-semibold">
				{domain ? (enabled ? 'Checking this site' : 'Paused on this site') : (busy ? 'Checking site…' : 'No website selected')}
			</div>
			<div class="truncate text-xs text-slate-600 dark:text-slate-300!" title={domain}>
				{domain || 'Open George on a web page.'}
			</div>
		</div>
	</section>
	<LocalModel />
	<footer class="flex items-center justify-between border-t border-slate-200 px-5 py-3 text-xs text-slate-600 dark:border-slate-800 dark:text-slate-300!">
		<a href="https://github.com/Automattic/harper" target="_blank" rel="noopener noreferrer">Powered by Harper</a>
		<a href="https://github.com/hndrxc/george" target="_blank" rel="noopener noreferrer">George on GitHub</a>
	</footer>
</main>

<style>
	:global(html), :global(body), :global(#app) {
		width: 344px;
		min-height: 0;
		margin: 0;
	}

	footer a {
		text-decoration: none;
	}

	footer a:hover {
		text-decoration: underline;
	}
</style>
