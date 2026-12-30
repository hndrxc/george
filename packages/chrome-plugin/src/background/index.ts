import {
	createBinaryModuleFromUrl,
	type Dialect,
	type LintConfig,
	LocalLinter,
	unpackWeirpackBytes,
} from 'harper.js';
import { type UnpackedLintGroups, unpackLint } from 'lint-framework';
import {
	ActivationKey,
	type AddToUserDictionaryRequest,
	type AddWeirpackRequest,
	type ClearIgnoredLintsResponse,
	createUnitResponse,
	type GetActivationKeyResponse,
	type GetConfigRequest,
	type GetConfigResponse,
	type GetConfiguredDomainsResponse,
	type GetDefaultStatusResponse,
	type GetDelayRequest,
	type GetDelayResponse,
	type GetDialectRequest,
	type GetDialectResponse,
	type GetDomainStatusRequest,
	type GetDomainStatusResponse,
	type GetEnabledDomainsResponse,
	type GetHotkeyResponse,
	type GetIsolateEnglishResponse,
	type GetLintDescriptionsRequest,
	type GetLintDescriptionsResponse,
	type GetLocalModelStateRequest,
	type GetLocalModelStateResponse,
	type GetStructuredConfigResponse,
	type GetUserDictionaryResponse,
	type GetWeirpacksResponse,
	type Hotkey,
	type IgnoreLintRequest,
	isLocalModelHash,
	type LintRequest,
	type LintResponse,
	type LlmLintRequest,
	type LlmLintResponse,
	type LocalModelSettings,
	type LocalModelStatus,
	type ModelResult,
	type RemoveWeirpackRequest,
	type Request,
	type ResetDomainRequest,
	type Response,
	type RewriteRequest,
	type RewriteResponse,
	type RewriteTone,
	type SetActivationKeyRequest,
	type SetConfigRequest,
	type SetDefaultDomainsStatusRequest,
	type SetDefaultStatusRequest,
	type SetDelayRequest,
	type SetDialectRequest,
	type SetDomainStatusRequest,
	type SetDomainStatusResponse,
	type SetHotkeyRequest,
	type SetIsolateEnglishRequest,
	type SetUserDictionaryRequest,
	type UnitResponse,
	type WeirpackMeta,
} from '../protocol';
import { detectBrowserDialect } from './detectDialect';

console.log('background is running');

chrome.runtime.onInstalled.addListener((details) => {
	if (
		details.reason === chrome.runtime.OnInstalledReason.INSTALL ||
		details.reason === chrome.runtime.OnInstalledReason.UPDATE
	) {
		chrome.runtime.setUninstallURL('');
		void chrome.storage.local.remove(['popupState', 'reportTabId', 'installedOn', 'reviewed']);
	}
});

chrome.runtime.onMessage.addListener((request, sender, sendResponse) => {
	handleRequest(request, sender).then(sendResponse);

	return true;
});

let linter: LocalLinter;
const WEIRPACKS_KEY = 'weirpacks';
const linterStorageKeys = [
	'dialect',
	'ignoredLints',
	'lintConfig',
	WEIRPACKS_KEY,
	'userDictionary',
];
let linterHasPersistedState = false;
const defaultEnabledDomains = [
	'old.reddit.com',
	'sh.reddit.com',
	'www.reddit.com',
	'chatgpt.com',
	'www.perplexity.ai',
	'textarea.online',
	'onlinenotepad.org',
	'webmail.porkbun.com',
	'mail.google.com',
	'trix-editor.org',
	'github.com',
	'linear.app',
	'messages.google.com',
	'blank.page',
	'blankpage.im',
	'froala.com',
	'playground.lexical.dev',
	'discord.com',
	'www.youtube.com',
	'www.instagram.com',
	'web.whatsapp.com',
	'outlook.live.com',
	'www.linkedin.com',
	'bsky.app',
	'pootlewriter.com',
	'www.tumblr.com',
	'dayone.me',
	'medium.com',
	'x.com',
	'www.notion.so',
	'hashnode.com',
	'www.slatejs.org',
	'localhost',
	'writewithharper.com',
	'prosemirror.net',
	'draftjs.org',
	'gitlab.com',
	'core.trac.wordpress.org',
	'write.ellipsus.com',
	'www.facebook.com',
	'www.upwork.com',
	'news.ycombinator.com',
	'classroom.google.com',
	'quilljs.com',
	'www.wattpad.com',
	'ckeditor.com',
	'app.slack.com',
	'openrouter.ai',
	'claude.ai',
	'docs.google.com',
	'gemini.google.com',
	'typst.app',
	'steamcommunity.com',
	'store.steampowered.com',
	'steampowered.com',
	'help.steampowered.com',
	'assistant.kagi.com',
	'spicychat.ai',
	'studio.novlr.org',
	'app.dabblewriter.com',
] as const;
const defaultEnabledDomainSet = new Set<string>(defaultEnabledDomains);

let linterReady = getDialect()
	.then(setDialect)
	.catch((err) => console.error('Failed to initialize linter:', err));

chrome.storage.onChanged.addListener((changes, areaName) => {
	if (areaName !== 'local') {
		return;
	}

	const resetLinter = linterStorageKeys.some((key) => {
		const change = changes[key];
		return change != null && change.oldValue !== undefined && change.newValue === undefined;
	});

	if (resetLinter) {
		linterReady = linterReady
			.then(async () => {
				await initializeLinter(await getDialect());
				linterHasPersistedState = false;
			})
			.catch((err) => console.error('Failed to reset linter:', err));
	}
});

/** Await this function to "wait" for the linter to boot up. */
async function ensureLinterReady() {
	await linterReady;
}

async function enableDefaultDomains() {
	for (const item of defaultEnabledDomains) {
		if (!(await isDomainSet(item))) {
			await setDomainEnable(item, true);
		}
	}
}

const defaultDomainsReady = enableDefaultDomains().catch((err) =>
	console.error('Failed to enable default domains:', err),
);

function handleRequest(message: Request, sender?: chrome.runtime.MessageSender): Promise<Response> {
	switch (message.kind) {
		case 'lint':
			return handleLint(message, sender);
		case 'llmLint':
			return handleLlmLint(message, sender);
		case 'rewrite':
			return handleRewrite(message, sender);
		case 'getLocalModelState':
			return handleGetLocalModelState(message, sender);
		case 'getLocalModelSettings':
			return getLocalModelSettings().then((settings) => ({
				kind: 'getLocalModelSettings',
				settings,
			}));
		case 'getLocalModelStatus':
			return getLocalModelStatus().then((status) => ({ kind: 'getLocalModelStatus', status }));
		case 'setLocalModelName':
			return chrome.storage.local.set({ localModelName: message.model }).then(createUnitResponse);
		case 'setLocalModelEnabled':
			return chrome.storage.local
				.set({ localModelEnabled: message.enabled === true })
				.then(createUnitResponse);
		case 'getConfig':
			return handleGetConfig(message);
		case 'getStructuredConfig':
			return handleGetStructuredConfig();
		case 'setConfig':
			return handleSetConfig(message);
		case 'getLintDescriptions':
			return handleGetLintDescriptions(message);
		case 'setDialect':
			return handleSetDialect(message);
		case 'getDialect':
			return handleGetDialect(message);
		case 'getIsolateEnglish':
			return handleGetIsolateEnglish();
		case 'setIsolateEnglish':
			return handleSetIsolateEnglish(message);
		case 'getOpenSuggestionsOnHover':
			return chrome.storage.local.get({ openSuggestionsOnHover: false }).then((stored) => ({
				kind: 'getOpenSuggestionsOnHover',
				enabled: stored.openSuggestionsOnHover === true,
			}));
		case 'setOpenSuggestionsOnHover':
			return chrome.storage.local
				.set({ openSuggestionsOnHover: message.enabled === true })
				.then(createUnitResponse);
		case 'getDelay':
			return handleGetDelay(message);
		case 'setDelay':
			return handleSetDelay(message);
		case 'getDomainStatus':
			return handleGetDomainStatus(message);
		case 'setDomainStatus':
			return handleSetDomainStatus(message);
		case 'getConfiguredDomains':
			return handleGetConfiguredDomains();
		case 'setDefaultDomainsStatus':
			return handleSetDefaultDomainsStatus(message);
		case 'resetDomain':
			return handleResetDomain(message);
		case 'addToUserDictionary':
			return handleAddToUserDictionary(message);
		case 'clearIgnoredLints':
			return handleClearIgnoredLints();
		case 'ignoreLint':
			return handleIgnoreLint(message);
		case 'setDefaultStatus':
			return handleSetDefaultStatus(message);
		case 'getDefaultStatus':
			return handleGetDefaultStatus();
		case 'getEnabledDomains':
			return handleGetEnabledDomains();
		case 'getUserDictionary':
			return handleGetUserDictionary();
		case 'setUserDictionary':
			return handleSetUserDictionary(message);
		case 'getActivationKey':
			return handleGetActivationKey();
		case 'setActivationKey':
			return handleSetActivationKey(message);
		case 'getHotkey':
			return handleGetHotkey();
		case 'setHotkey':
			return handleSetHotkey(message);
		case 'openOptions':
			chrome.runtime.openOptionsPage();
			return Promise.resolve(createUnitResponse());
		case 'getWeirpacks':
			return handleGetWeirpacks();
		case 'addWeirpack':
			return handleAddWeirpack(message);
		case 'removeWeirpack':
			return handleRemoveWeirpack(message);
	}
}

/** Handle a request for linting. */
async function handleLint(
	req: LintRequest,
	sender?: chrome.runtime.MessageSender,
): Promise<LintResponse> {
	await ensureLinterReady();
	await resetLinterIfPersistedStateWasCleared();

	// Keep the content-script keepalive ping cheap; empty requests should not hit inheritance or linting.
	if (req.text.length === 0) {
		return { kind: 'lints', lints: {} };
	}

	if (!(await shouldLintForRequest(req, sender))) {
		return { kind: 'lints', lints: {} };
	}

	const isolateEnglish = req.options?.isolateEnglish === true || (await getIsolateEnglish());
	const grouped = await linter.organizedLints(req.text, { ...req.options, isolateEnglish });
	const unpackedEntries = await Promise.all(
		Object.entries(grouped).map(async ([source, lints]) => {
			const unpacked = await Promise.all(lints.map((lint) => unpackLint(req.text, lint, linter)));

			// Free the lints
			lints.forEach((l) => {
				l.free();
			});

			return [source, unpacked] as const;
		}),
	);
	const unpackedBySource = Object.fromEntries(unpackedEntries) as UnpackedLintGroups;
	return { kind: 'lints', lints: unpackedBySource };
}

async function resetLinterIfPersistedStateWasCleared(): Promise<void> {
	if (!linterHasPersistedState) {
		return;
	}

	const stored = await chrome.storage.local.get(linterStorageKeys);
	const hasStoredLinterState = linterStorageKeys.some((key) => stored[key] !== undefined);
	if (!hasStoredLinterState) {
		await initializeLinter(await getDialect());
		linterHasPersistedState = false;
	}
}

async function shouldLintForRequest(
	req: { domain: string },
	sender?: chrome.runtime.MessageSender,
): Promise<boolean> {
	if (await enabledForDomain(req.domain)) {
		return true;
	}

	if (await isDomainSet(req.domain)) {
		return false;
	}

	const parentDomain = getParentDomain(sender);
	if (parentDomain == null || parentDomain === req.domain) {
		return false;
	}

	return await enabledForDomain(parentDomain);
}

function getParentDomain(sender?: chrome.runtime.MessageSender): string | null {
	const url = sender?.tab?.url;
	if (url == null) {
		return null;
	}

	try {
		return new URL(url).hostname;
	} catch {
		return null;
	}
}

async function getLocalModelSettings(): Promise<LocalModelSettings> {
	const { localModelEnabled, localModelName } = await chrome.storage.local.get({
		localModelEnabled: true,
		localModelName: '',
	});
	return { enabled: localModelEnabled === true, model: localModelName };
}

function requestGeorge(
	model: string,
	sentences?: LlmLintRequest['sentences'],
	rewrite?: { text: string; tone: RewriteTone; attempt: number },
) {
	return fetch(`http://127.0.0.1:4747/v1/${rewrite ? 'rewrite' : sentences ? 'check' : 'status'}`, {
		method: 'POST',
		headers: { 'Content-Type': 'application/json' },
		body: JSON.stringify(
			rewrite
				? {
						model: model || undefined,
						text: rewrite.text,
						tone: rewrite.tone,
						attempt: rewrite.attempt,
					}
				: { model: model || undefined, sentences },
		),
		credentials: 'omit',
		redirect: 'error',
		signal: AbortSignal.timeout(rewrite || sentences ? 120_000 : 4000),
	});
}

async function getLocalModelStatus(): Promise<LocalModelStatus | null> {
	const { model } = await getLocalModelSettings();
	try {
		const response = await requestGeorge(model);
		if (!response.ok) return null;
		const status = await response.json();
		return typeof status?.model === 'string' &&
			typeof status.ollama === 'boolean' &&
			typeof status.available === 'boolean'
			? status
			: null;
	} catch {
		return null;
	}
}

async function handleLlmLint(
	req: LlmLintRequest,
	sender?: chrome.runtime.MessageSender,
): Promise<LlmLintResponse> {
	const empty: LlmLintResponse = { kind: 'llmLint', results: [] };
	if (!(await shouldLintForRequest(req, sender))) return empty;
	const { enabled, model } = await getLocalModelSettings();
	if (!enabled) return empty;

	try {
		const response = await requestGeorge(model, req.sentences);
		if (!response.ok) return empty;

		const data: { results: ModelResult[] } = await response.json();
		if (!Array.isArray(data?.results) || data.results.length !== req.sentences.length) return empty;
		for (const [i, result] of data.results.entries()) {
			const sentence = req.sentences[i];
			if (result?.id !== sentence.id || !Array.isArray(result.edits)) return empty;
			for (const edit of result.edits) {
				if (
					!Number.isInteger(edit?.start) ||
					!Number.isInteger(edit.end) ||
					edit.start < 0 ||
					edit.start > edit.end ||
					edit.end > sentence.text.length ||
					typeof edit.replacement !== 'string'
				)
					return empty;
			}
		}
		return { kind: 'llmLint', results: data.results };
	} catch {
		return empty;
	}
}

async function handleRewrite(
	req: RewriteRequest,
	sender?: chrome.runtime.MessageSender,
): Promise<RewriteResponse> {
	const offline: RewriteResponse = { kind: 'rewrite', rewrite: null, error: 'offline' };
	if (!(await shouldLintForRequest(req, sender))) {
		return { kind: 'rewrite', rewrite: null, error: 'disabled' };
	}
	const { enabled, model } = await getLocalModelSettings();
	if (!enabled) return { kind: 'rewrite', rewrite: null, error: 'disabled' };

	const text = typeof req.text === 'string' ? req.text.trim() : '';
	const tone: RewriteTone = req.tone;
	const attempt = req.attempt ?? 0;
	if (
		!text ||
		text.length > 1600 ||
		(tone !== 'formal' && tone !== 'friendlier' && tone !== 'shorter' && tone !== 'clearer') ||
		!Number.isInteger(attempt) ||
		attempt < 0 ||
		attempt > 100
	) {
		return offline;
	}

	try {
		const response = await requestGeorge(model, undefined, { text, tone, attempt });
		if (!response.ok) return offline;
		const data: { rewrite: string | null } = await response.json();
		if (
			data === null ||
			typeof data !== 'object' ||
			!('rewrite' in data) ||
			(data.rewrite !== null && (typeof data.rewrite !== 'string' || data.rewrite.length > 2000))
		) {
			return offline;
		}
		return { kind: 'rewrite', rewrite: data.rewrite };
	} catch {
		return offline;
	}
}

async function handleGetLocalModelState(
	req: GetLocalModelStateRequest,
	sender?: chrome.runtime.MessageSender,
): Promise<GetLocalModelStateResponse> {
	const kind = 'getLocalModelState';
	if (!(await shouldLintForRequest(req, sender))) {
		return { kind, state: { enabled: false, ignoredHashes: [] } };
	}

	const stored = await chrome.storage.local.get({
		localModelEnabled: true,
		localModelIgnoredHashes: [],
	});
	return {
		kind,
		state: {
			enabled: stored.localModelEnabled === true,
			ignoredHashes: stored.localModelIgnoredHashes,
		},
	};
}

async function handleGetConfig(_req: GetConfigRequest): Promise<GetConfigResponse> {
	await ensureLinterReady();
	return { kind: 'getConfig', config: await getLintConfig() };
}

async function handleGetStructuredConfig(): Promise<GetStructuredConfigResponse> {
	await ensureLinterReady();
	return {
		kind: 'getStructuredConfig',
		config: JSON.parse(await linter.getStructuredLintConfigJSON()),
	};
}

async function handleSetConfig(req: SetConfigRequest): Promise<UnitResponse> {
	await ensureLinterReady();
	await setLintConfig(req.config);

	return createUnitResponse();
}

async function handleSetDialect(req: SetDialectRequest): Promise<UnitResponse> {
	await setDialect(req.dialect);

	return createUnitResponse();
}

async function handleGetDialect(_req: GetDialectRequest): Promise<GetDialectResponse> {
	return { kind: 'getDialect', dialect: await getDialect() };
}

async function handleGetIsolateEnglish(): Promise<GetIsolateEnglishResponse> {
	return { kind: 'getIsolateEnglish', isolateEnglish: await getIsolateEnglish() };
}

async function handleSetIsolateEnglish(req: SetIsolateEnglishRequest): Promise<UnitResponse> {
	await setIsolateEnglish(req.isolateEnglish);

	return createUnitResponse();
}

async function handleGetDelay(_req: GetDelayRequest): Promise<GetDelayResponse> {
	return { kind: 'getDelay', delay: await getDelay() };
}

async function handleSetDelay(req: SetDelayRequest): Promise<UnitResponse> {
	await setDelay(req.delay);

	return createUnitResponse();
}

function updateLocalModelIgnoredHashes(hash?: string): Promise<void> {
	return navigator.locks.request('localModelIgnoredHashes', async () => {
		if (hash === undefined) {
			await chrome.storage.local.remove('localModelIgnoredHashes');
			return;
		}

		const { localModelIgnoredHashes } = await chrome.storage.local.get({
			localModelIgnoredHashes: [] as string[],
		});
		if (!localModelIgnoredHashes.includes(hash)) {
			localModelIgnoredHashes.push(hash);
			await chrome.storage.local.set({ localModelIgnoredHashes });
		}
	});
}

/** Reset ignored suggestions globally and acknowledge only after the reset is saved. */
async function handleClearIgnoredLints(): Promise<ClearIgnoredLintsResponse> {
	try {
		await updateLocalModelIgnoredHashes();
		await ensureLinterReady();
		await linter.clearIgnoredLints();
		await setIgnoredLints(await linter.exportIgnoredLints());
		return { kind: 'clearIgnoredLints', success: true };
	} catch (error) {
		console.error('Failed to clear ignored suggestions:', error);
		return { kind: 'clearIgnoredLints', success: false };
	}
}

async function handleIgnoreLint(req: IgnoreLintRequest): Promise<UnitResponse> {
	if (isLocalModelHash(req.contextHash)) {
		await updateLocalModelIgnoredHashes(req.contextHash);
		return createUnitResponse();
	}

	await ensureLinterReady();
	await linter.ignoreLintHash(BigInt(req.contextHash));
	await setIgnoredLints(await linter.exportIgnoredLints());

	return createUnitResponse();
}

async function handleGetDefaultStatus(): Promise<GetDefaultStatusResponse> {
	return {
		kind: 'getDefaultStatus',
		enabled: await enabledByDefault(),
	};
}

async function handleGetEnabledDomains(): Promise<GetEnabledDomainsResponse> {
	await defaultDomainsReady;
	const domains = [
		...new Set(
			(await getStoredDomainStatuses())
				.filter((domain) => domain.enabled)
				.map((domain) => stripWww(domain.domain)),
		),
	].sort();

	return { kind: 'getEnabledDomains', domains };
}

async function handleGetDomainStatus(
	req: GetDomainStatusRequest,
): Promise<GetDomainStatusResponse> {
	return {
		kind: 'getDomainStatus',
		domain: req.domain,
		enabled: await enabledForDomain(req.domain),
	};
}

async function handleGetConfiguredDomains(): Promise<GetConfiguredDomainsResponse> {
	await defaultDomainsReady;

	// Non-default overrides, deduped so a legacy `www.` key can't shadow the canonical one.
	const stored = await getStoredDomainStatuses();
	const bareStoredKeys = new Set(
		stored.map(({ domain }) => domain).filter((domain) => !domain.startsWith('www.')),
	);
	const customByDomain = new Map<string, boolean>();
	for (const { domain, enabled } of stored) {
		const normalized = stripWww(domain);
		if (isDefaultDomain(normalized)) {
			continue;
		}
		if (domain.startsWith('www.') && bareStoredKeys.has(normalized)) {
			continue;
		}
		if (!customByDomain.has(normalized)) {
			customByDomain.set(normalized, enabled);
		}
	}

	const defaultDomains = await Promise.all(
		defaultEnabledDomains.map(async (domain) => ({
			domain,
			enabled: await enabledForDomain(domain),
			isDefault: true,
		})),
	);

	const customDomains = [...customByDomain.entries()]
		.map(([domain, enabled]) => ({ domain, enabled, isDefault: false }))
		.sort((a, b) => a.domain.localeCompare(b.domain));

	return {
		kind: 'getConfiguredDomains',
		domains: [...defaultDomains, ...customDomains],
	};
}

async function handleSetDomainStatus(
	req: SetDomainStatusRequest,
): Promise<SetDomainStatusResponse> {
	await defaultDomainsReady;
	const changed = await setDomainEnable(req.domain, req.enabled, req.overrideValue);

	return { kind: 'setDomainStatus', changed };
}

async function handleSetDefaultDomainsStatus(
	req: SetDefaultDomainsStatusRequest,
): Promise<UnitResponse> {
	await defaultDomainsReady;
	await chrome.storage.local.set(
		Object.fromEntries(
			defaultEnabledDomains.map((domain) => [formatDomainKey(stripWww(domain)), req.enabled]),
		),
	);

	return createUnitResponse();
}

async function handleResetDomain(req: ResetDomainRequest): Promise<UnitResponse> {
	await defaultDomainsReady;
	const domain = stripWww(req.domain);
	await chrome.storage.local.remove([formatDomainKey(domain), formatDomainKey(`www.${domain}`)]);

	return createUnitResponse();
}

async function handleSetDefaultStatus(req: SetDefaultStatusRequest): Promise<UnitResponse> {
	await setDefaultEnable(req.enabled);

	return createUnitResponse();
}

async function handleGetLintDescriptions(
	_req: GetLintDescriptionsRequest,
): Promise<GetLintDescriptionsResponse> {
	await ensureLinterReady();
	return {
		kind: 'getLintDescriptions',
		descriptions: await linter.getLintDescriptionsHTML(),
	};
}

async function handleSetUserDictionary(req: SetUserDictionaryRequest): Promise<UnitResponse> {
	await ensureLinterReady();
	await resetDictionary();
	await addToDictionary(req.words);

	return createUnitResponse();
}

async function handleAddToUserDictionary(req: AddToUserDictionaryRequest): Promise<UnitResponse> {
	await ensureLinterReady();
	await addToDictionary(req.words);

	return createUnitResponse();
}

async function handleGetUserDictionary(): Promise<GetUserDictionaryResponse> {
	const dict = await getUserDictionary();

	return { kind: 'getUserDictionary', words: dict };
}

async function handleGetActivationKey(): Promise<GetActivationKeyResponse> {
	const key = await getActivationKey();

	return { kind: 'getActivationKey', key };
}

async function handleSetActivationKey(req: SetActivationKeyRequest): Promise<UnitResponse> {
	if (!Object.values(ActivationKey).includes(req.key)) {
		throw new Error(`Invalid activation key: ${req.key}`);
	}
	await setActivationKey(req.key);

	return createUnitResponse();
}

async function handleGetHotkey(): Promise<GetHotkeyResponse> {
	const hotkey = await getHotkey();

	return { kind: 'getHotkey', hotkey };
}

async function handleSetHotkey(req: SetHotkeyRequest): Promise<UnitResponse> {
	// Create a plain object to avoid proxy cloning issues
	const hotkey = {
		modifiers: [...req.hotkey.modifiers],
		key: req.hotkey.key,
	};
	await setHotkey(hotkey);

	return createUnitResponse();
}

async function handleGetWeirpacks(): Promise<GetWeirpacksResponse> {
	const stored = await getStoredWeirpacks();
	const weirpacks: WeirpackMeta[] = stored.map((item) => ({
		id: item.id,
		name: item.name,
		filename: item.filename,
		version: item.version,
		installedAt: item.installedAt,
	}));

	return { kind: 'getWeirpacks', weirpacks };
}

async function handleAddWeirpack(req: AddWeirpackRequest): Promise<UnitResponse> {
	await ensureLinterReady();
	const bytes = Uint8Array.from(req.bytes);
	const failures = await linter.loadWeirpackFromBytes(bytes);
	if (failures !== undefined) {
		throw new Error(
			`This Weirpack has failing tests (${Object.keys(failures).length} rule(s) failed) and was not loaded.`,
		);
	}

	const manifest = unpackWeirpackBytes(bytes).manifest;
	const candidateName = manifest.name;
	const candidateVersion = manifest.version;
	const name =
		typeof candidateName === 'string' && candidateName.trim().length > 0
			? candidateName.trim()
			: req.filename;
	const version =
		typeof candidateVersion === 'string' && candidateVersion.trim().length > 0
			? candidateVersion.trim()
			: null;

	const current = await getStoredWeirpacks();
	current.push({
		id: createWeirpackId(),
		name,
		filename: req.filename,
		version,
		installedAt: new Date().toISOString(),
		bytesBase64: bytesToBase64(bytes),
	});
	await setStoredWeirpacks(current);

	return createUnitResponse();
}

async function handleRemoveWeirpack(req: RemoveWeirpackRequest): Promise<UnitResponse> {
	await ensureLinterReady();
	const current = await getStoredWeirpacks();
	const next = current.filter((item) => item.id !== req.id);
	await setStoredWeirpacks(next);

	initializeLinter(await linter.getDialect());
	return createUnitResponse();
}

/** Set the lint configuration inside the global `linter` and in permanent storage. */
async function setLintConfig(lintConfig: LintConfig): Promise<void> {
	await linter.setLintConfig(lintConfig);
	linterHasPersistedState = true;

	const json = await linter.getLintConfigAsJSON();

	await chrome.storage.local.set({ lintConfig: json });
}

/** Get the lint configuration from permanent storage. */
async function getLintConfig(): Promise<LintConfig> {
	const json = await linter.getLintConfigAsJSON();
	const resp = await chrome.storage.local.get({ lintConfig: json });
	return JSON.parse(resp.lintConfig);
}

/** Update the linter's ignored suggestions and save them to permanent storage. */
async function setIgnoredLints(state: string): Promise<void> {
	await linter.importIgnoredLints(state);
	linterHasPersistedState = true;

	const json = await linter.exportIgnoredLints();

	await chrome.storage.local.set({ ignoredLints: json });
}

/** Get the ignored lint state from permanent storage. */
async function getIgnoredLints(): Promise<string> {
	const state = await linter.exportIgnoredLints();
	const resp = await chrome.storage.local.get({ ignoredLints: state });
	return resp.ignoredLints;
}

async function getDialect(): Promise<Dialect> {
	const resp = await chrome.storage.local.get('dialect');

	// If user hasn't set a dialect, try to detect from browser language
	if (resp.dialect === undefined) {
		return detectBrowserDialect();
	}

	return resp.dialect;
}

async function getIsolateEnglish(): Promise<boolean> {
	const resp = await chrome.storage.local.get({ isolateEnglish: false });
	return resp.isolateEnglish === true;
}

async function setIsolateEnglish(isolateEnglish: boolean): Promise<void> {
	await chrome.storage.local.set({ isolateEnglish });
}

async function getActivationKey(): Promise<ActivationKey> {
	const resp = await chrome.storage.local.get({
		activationKey: ActivationKey.Off,
	});
	return resp.activationKey;
}

async function getHotkey(): Promise<Hotkey> {
	const resp = await chrome.storage.local.get({
		hotkey: { modifiers: ['Ctrl'], key: 'e' },
	});
	return resp.hotkey;
}

async function setActivationKey(key: ActivationKey) {
	await chrome.storage.local.set({ activationKey: key });
}

async function setHotkey(hotkey: Hotkey) {
	await chrome.storage.local.set({ hotkey: hotkey });
}

async function initializeLinter(dialect: Dialect) {
	if (linter != null) {
		linter.dispose();
	}

	linter = new LocalLinter({
		binary: createBinaryModuleFromUrl(chrome.runtime.getURL('./wasm/harper_wasm_bg.wasm')),
		dialect,
	});

	await Promise.all([
		getIgnoredLints().then((i) => linter.importIgnoredLints(i)),
		getUserDictionary().then((u) => linter.importWords(u)),
		getLintConfig().then((c) => linter.setLintConfig(c)),
		loadStoredWeirpacksIntoLinter(),
	]);

	await linter.setup();
}

async function setDialect(dialect: Dialect) {
	linterHasPersistedState = true;
	await chrome.storage.local.set({ dialect });
	await initializeLinter(dialect);
}

async function setDelay(delay: number) {
	const normalizedDelay = Number.isFinite(delay) ? Math.max(0, Math.trunc(delay)) : 0;
	await chrome.storage.local.set({ delay: normalizedDelay });
}

async function getDelay(): Promise<number> {
	const resp = await chrome.storage.local.get({ delay: 0 });
	const { delay } = resp;

	return typeof delay === 'number' && Number.isFinite(delay) && delay >= 0 ? delay : 0;
}

/** Format the key to be used in local storage to store domain status. */
function formatDomainKey(domain: string): string {
	return `domainStatus ${domain}`;
}

/** Storage keys use `www.`-stripped hostnames. */
function stripWww(domain: string): string {
	return domain.replace(/^www\./, '');
}

async function getStoredDomainStatuses(): Promise<Array<{ domain: string; enabled: boolean }>> {
	const all = await chrome.storage.local.get();
	const prefix = formatDomainKey(''); // yields 'domainStatus '

	return Object.entries(all)
		.filter(([key, value]) => typeof value === 'boolean' && key.startsWith(prefix))
		.map(([key, enabled]) => ({
			domain: key.substring(prefix.length),
			enabled: enabled as boolean,
		}))
		.sort((a, b) => a.domain.localeCompare(b.domain));
}

/**
 * Try the canonical key first, then the legacy `www.` key, for either hostname.
 */
function getDomainLookupCandidates(domain: string): string[] {
	const bare = stripWww(domain);
	return [bare, `www.${bare}`];
}

/** True if the domain is a bundled default or a `www.`-stripped alias of one. */
function isDefaultDomain(domain: string): boolean {
	const bare = stripWww(domain);
	return defaultEnabledDomainSet.has(bare) || defaultEnabledDomainSet.has(`www.${bare}`);
}

/**
 * Looks up a domain-specific enable/disable setting in local storage.
 * The lookup is normalized through `getDomainLookupCandidates` so we can try
 * both the exact hostname and a `www.`-stripped variant when sites are stored
 * under either form. Returns `undefined` when no stored override exists.
 */
async function getStoredDomainStatus(domain: string): Promise<boolean | undefined> {
	const candidates = getDomainLookupCandidates(domain);
	const response = await chrome.storage.local.get(candidates.map(formatDomainKey));

	for (const candidate of candidates) {
		const value = response[formatDomainKey(candidate)];
		if (typeof value === 'boolean') {
			return value;
		}
	}

	return undefined;
}

/** Check if Harper has been enabled for a given domain. */
async function enabledForDomain(domain: string): Promise<boolean> {
	const stored = await getStoredDomainStatus(domain);
	if (stored !== undefined) {
		return stored;
	}

	if (isDefaultDomain(domain)) {
		return true;
	}

	return await enabledByDefault();
}

/** Set whether Harper is enabled for a given domain.
 *
 * @param overrideValue dictates whether this should override a previous setting.
 * @returns whether the effective enable/disable state changed.
 * */
async function setDomainEnable(
	domain: string,
	status: boolean,
	overrideValue = true,
): Promise<boolean> {
	let shouldSet = !(await isDomainSet(domain));

	if (overrideValue) {
		shouldSet = true;
	}

	if (!shouldSet) {
		return false;
	}

	const changed = (await enabledForDomain(domain)) !== status;
	await chrome.storage.local.set({ [formatDomainKey(stripWww(domain))]: status });

	return changed;
}

/** Set whether Harper is enabled by default. */
async function setDefaultEnable(status: boolean) {
	await chrome.storage.local.set({ defaultEnable: status });
}

/** Check if Harper has been enabled by default. */
async function enabledByDefault(): Promise<boolean> {
	const req = await chrome.storage.local.get({ defaultEnable: false });
	return req.defaultEnable;
}

/** Check whether Harper's state has been set for a given domain. */
async function isDomainSet(domain: string): Promise<boolean> {
	return (await getStoredDomainStatus(domain)) !== undefined;
}

/** Reset the persistent user dictionary. */
async function resetDictionary(): Promise<void> {
	await chrome.storage.local.set({ userDictionary: null });

	initializeLinter(await linter.getDialect());
}

/** Add words to the persistent user dictionary. */
async function addToDictionary(words: string[]): Promise<void> {
	const exported = await linter.exportWords();
	exported.push(...words);
	linterHasPersistedState = true;

	await Promise.all([
		linter.importWords(exported),
		chrome.storage.local.set({ userDictionary: exported }),
	]);
}

/** Grab the user dictionary from persistent storage. */
async function getUserDictionary(): Promise<string[]> {
	const resp = await chrome.storage.local.get({ userDictionary: [] });
	// `resetDictionary` stores null, which the default above does not replace.
	return resp.userDictionary ?? [];
}

type StoredWeirpack = WeirpackMeta & {
	bytesBase64: string;
};

function createWeirpackId(): string {
	return crypto.randomUUID?.() ?? `${Date.now()}-${Math.random()}`;
}

function bytesToBase64(bytes: Uint8Array): string {
	let binary = '';
	for (const byte of bytes) {
		binary += String.fromCharCode(byte);
	}
	return btoa(binary);
}

function base64ToBytes(encoded: string) {
	const binary = atob(encoded);
	const bytes = new Uint8Array(binary.length);
	for (let i = 0; i < binary.length; i++) {
		bytes[i] = binary.charCodeAt(i);
	}
	return bytes;
}

async function setStoredWeirpacks(weirpacks: StoredWeirpack[]): Promise<void> {
	linterHasPersistedState = true;
	await chrome.storage.local.set({ [WEIRPACKS_KEY]: weirpacks });
}

async function getStoredWeirpacks(): Promise<StoredWeirpack[]> {
	const response = await chrome.storage.local.get({
		[WEIRPACKS_KEY]: [] as StoredWeirpack[],
	});
	const value = response[WEIRPACKS_KEY];
	return Array.isArray(value) ? value : [];
}

async function loadStoredWeirpacksIntoLinter(): Promise<void> {
	const weirpacks = await getStoredWeirpacks();
	for (const weirpack of weirpacks) {
		try {
			const failures = await linter.loadWeirpackFromBytes(base64ToBytes(weirpack.bytesBase64));
			if (failures !== undefined) {
				console.error(`Stored Weirpack ${weirpack.name} failed tests`, failures);
			}
		} catch (error) {
			console.error(`Failed to load stored Weirpack ${weirpack.name}`, error);
		}
	}
}
