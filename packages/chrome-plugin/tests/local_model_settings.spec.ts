import type { BrowserContext, Page } from '@playwright/test';
import { expect, test } from './fixtures';
import { installModel } from './modelTestUtils';
import {
	getBackground,
	getTextarea,
	openExtensionPage,
	waitForHighlightsToSettle,
} from './testUtils';

const STATUS_URL = 'http://127.0.0.1:4747/v1/status';
const cake = 'We had cake for desert.';

type ServerState = {
	ollama: boolean;
	installed: string[];
	serverDefault: string;
	abortStatus: boolean;
};

async function installGeorge(context: BrowserContext, state?: Partial<ServerState>) {
	const server: ServerState = {
		ollama: true,
		installed: ['qwen3.5:2b', 'qwen3.5:4b', 'qwen3.5:4b-q8_0', 'gemma4:e2b-it-qat'],
		serverDefault: 'qwen3.5:2b',
		abortStatus: false,
		...state,
	};
	const stub = await installModel(context);
	await context.route(STATUS_URL, async (route) => {
		if (server.abortStatus) return route.abort('failed');
		const request = route.request();
		const headers = {
			'access-control-allow-origin': request.headers().origin,
			'access-control-allow-methods': 'POST',
			'access-control-allow-headers': 'content-type',
		};
		if (request.method() === 'OPTIONS') return route.fulfill({ status: 204, headers });
		const model = request.postDataJSON().model ?? server.serverDefault;
		await route.fulfill({
			headers,
			json: {
				ollama: server.ollama,
				model,
				available: server.ollama && server.installed.includes(model),
			},
		});
	});
	return { state: server, requests: stub.requests };
}

async function openMainPopup(context: BrowserContext, page: Page) {
	await openExtensionPage(context, page, 'popup.html');
}

async function storedSettings(context: BrowserContext) {
	const background = await getBackground(context);
	return background.evaluate(async () => {
		const value = await chrome.storage.local.get(['localModelEnabled', 'localModelName']);
		return {
			enabled: value.localModelEnabled !== false,
			model: typeof value.localModelName === 'string' ? value.localModelName : '',
		};
	});
}

function localSwitch(page: Page) {
	return page.getByRole('switch', { name: 'Local suggestions' });
}

function modelSelect(page: Page) {
	return page.getByLabel('Model', { exact: true });
}

function modelStatus(page: Page) {
	return page.getByRole('region', { name: 'Local model settings' }).getByRole('status');
}

function desertHighlight(page: Page) {
	return page.locator('#harper-highlight[data-problem-text="desert"]');
}

test.skip(
	({ browserName }) => browserName !== 'chromium',
	'Requires Chromium worker interception.',
);

test('shows the effective server-default model when ready', async ({ context, page }) => {
	await installGeorge(context);
	await openMainPopup(context, page);

	await expect(localSwitch(page)).toHaveAttribute('aria-checked', 'true');
	await expect(modelSelect(page)).toHaveValue('');
	await expect(modelStatus(page)).toContainText('Ready');
	await expect(modelStatus(page)).toContainText('Server default: qwen3.5:2b');
});

test('changing the model refreshes status and is sent to /v1/check', async ({ context, page }) => {
	const stub = await installGeorge(context);
	await openMainPopup(context, page);
	await expect(modelStatus(page)).toContainText('Ready', { timeout: 30000 });

	await modelSelect(page).selectOption('qwen3.5:4b');
	await expect.poll(() => storedSettings(context)).toEqual({ enabled: true, model: 'qwen3.5:4b' });
	await expect(modelStatus(page)).toContainText('Ready');
	await expect(modelStatus(page)).toContainText('qwen3.5:4b');
	await expect(modelStatus(page)).not.toContainText('Server default');

	await page.goto('http://localhost:8081/simple_textarea.html');
	await getTextarea(page).fill(cake);
	await expect(desertHighlight(page)).toBeVisible();
	expect(stub.requests.at(-1)?.model).toBe('qwen3.5:4b');
});

for (const model of ['qwen3.5:4b-q8_0', 'gemma4:e2b-it-qat']) {
	test(`selecting ${model} persists, refreshes status and is sent to /v1/check`, async ({
		context,
		page,
	}) => {
		const stub = await installGeorge(context);
		await openMainPopup(context, page);
		await expect(modelStatus(page)).toContainText('Ready', { timeout: 30000 });

		await modelSelect(page).selectOption(model);
		await expect.poll(() => storedSettings(context)).toEqual({ enabled: true, model });
		await expect(modelStatus(page)).toContainText('Ready');
		await expect(modelStatus(page)).toContainText(model);
		await expect(modelStatus(page)).not.toContainText('Server default');

		await openMainPopup(context, page);
		await expect(modelSelect(page)).toHaveValue(model);
		await expect(modelStatus(page)).toContainText(model);

		await page.goto('http://localhost:8081/simple_textarea.html');
		await getTextarea(page).fill(cake);
		await expect(desertHighlight(page)).toBeVisible();
		expect(stub.requests.at(-1)?.model).toBe(model);
	});
}

test('local toggle is independent of Harper and the selected model', async ({ context, page }) => {
	const stub = await installGeorge(context);
	await openMainPopup(context, page);
	await expect(modelStatus(page)).toContainText('Ready', { timeout: 30000 });
	await modelSelect(page).selectOption('qwen3.5:4b');
	await expect.poll(() => storedSettings(context)).toEqual({ enabled: true, model: 'qwen3.5:4b' });

	await localSwitch(page).click();
	await expect(localSwitch(page)).toHaveAttribute('aria-checked', 'false');
	await expect.poll(() => storedSettings(context)).toEqual({ enabled: false, model: 'qwen3.5:4b' });

	await page.goto('http://localhost:8081/simple_textarea.html');
	const editor = getTextarea(page);
	await editor.fill(`${cake}\nThis is an test.`);
	await expect(page.locator('#harper-highlight[data-problem-text="an"]')).toBeVisible();
	await waitForHighlightsToSettle(page);
	expect(await desertHighlight(page).count()).toBe(0);
	expect(stub.requests).toEqual([]);

	await openMainPopup(context, page);
	await expect(localSwitch(page)).toHaveAttribute('aria-checked', 'false');
	await expect(modelSelect(page)).toHaveValue('qwen3.5:4b');
	await localSwitch(page).click();
	await expect(localSwitch(page)).toHaveAttribute('aria-checked', 'true');
	await expect.poll(() => storedSettings(context)).toEqual({ enabled: true, model: 'qwen3.5:4b' });

	await page.goto('http://localhost:8081/simple_textarea.html');
	await getTextarea(page).fill(cake);
	await expect(desertHighlight(page)).toBeVisible();
	expect(stub.requests.at(-1)?.model).toBe('qwen3.5:4b');
});

test('distinguishes Ollama offline from ready', async ({ context, page }) => {
	await installGeorge(context, { ollama: false });
	await openMainPopup(context, page);
	await expect(modelStatus(page)).toContainText('Ollama offline', { timeout: 30000 });
	await expect(modelStatus(page)).not.toContainText('Ready');
});

test('distinguishes a model that is not installed', async ({ context, page }) => {
	await installGeorge(context, { installed: [] });
	await openMainPopup(context, page);
	await expect(modelStatus(page)).toContainText('Model not installed', { timeout: 30000 });
	await expect(modelStatus(page)).toContainText('qwen3.5:2b');
	await expect(modelStatus(page)).not.toContainText('Ready');
});

test('distinguishes George offline', async ({ context, page }) => {
	await installGeorge(context, { abortStatus: true });
	await openMainPopup(context, page);
	await expect(modelStatus(page)).toContainText('George offline', { timeout: 30000 });
});

test('manual refresh rechecks the local model status', async ({ context, page }) => {
	const stub = await installGeorge(context, { ollama: false });
	await openMainPopup(context, page);
	await expect(modelStatus(page)).toContainText('Ollama offline', { timeout: 30000 });

	stub.state.ollama = true;
	await page.getByRole('button', { name: 'Refresh local model status' }).click();
	await expect(modelStatus(page)).toContainText('Ready');
	await expect(modelStatus(page)).toContainText('Server default: qwen3.5:2b');
});
