import type { BrowserContext, Page } from '@playwright/test';
import { expect, test } from './fixtures';
import { installModel } from './modelTestUtils';
import { getBackground, getTextarea, setStoredDomainStatus } from './testUtils';

const url = 'http://localhost:8081/simple_textarea.html';
const endpoint = 'http://127.0.0.1:4747/v1/rewrite';
const original = 'Send the final report.';
const proposal = 'Could you send the final report?';

test.skip(
	({ browserName }) => browserName !== 'chromium',
	'Requires Chromium accessibility and worker interception.',
);

async function tools(page: Page) {
	const cdp = await page.context().newCDPSession(page);
	await cdp.send('Accessibility.enable');
	async function find(name: string) {
		const tree = await cdp.send('Accessibility.getFullAXTree');
		return tree.nodes.find((node) => !node.ignored && node.name?.value === name)?.backendDOMNodeId;
	}
	async function visible(name: string) {
		await expect.poll(() => find(name)).toBeDefined();
	}
	async function click(name: string) {
		await visible(name);
		const { model } = await cdp.send('DOM.getBoxModel', { backendNodeId: await find(name) });
		const [x, y, , , right, bottom] = model.border;
		await page.mouse.click((x + right) / 2, (y + bottom) / 2);
	}
	return { visible, click, find };
}

async function intercept(context: BrowserContext, replies: (string | null)[]) {
	const sent: { text: string; tone: string; attempt: number; model?: string }[] = [];
	await context.route(endpoint, async (route) => {
		const request = route.request();
		const headers = {
			'access-control-allow-origin': request.headers().origin,
			'access-control-allow-methods': 'POST',
			'access-control-allow-headers': 'content-type',
		};
		if (request.method() === 'OPTIONS') return route.fulfill({ status: 204, headers });
		sent.push(request.postDataJSON());
		if (!replies.length) return route.abort();
		await route.fulfill({ headers, json: { rewrite: replies.shift() } });
	});
	return sent;
}

test('review, copy and retry never edit the field; Replace changes only selected text and supports undo', async ({
	context,
	page,
}) => {
	const next = 'Please send the final report.';
	const sent = await intercept(context, [proposal, next]);
	await context.grantPermissions(['clipboard-write', 'clipboard-read'], {
		origin: new URL(url).origin,
	});
	const worker = await getBackground(context);
	await worker.evaluate(() => chrome.storage.local.set({ localModelName: 'qwen3.5:4b' }));
	await page.goto(url);
	const ui = await tools(page);
	const editor = getTextarea(page);
	const prefix = 'First: ';
	const text = `${prefix}${original} Last.`;
	await editor.fill(text);
	await editor.evaluate(
		(field, [start, end]) => (field as HTMLTextAreaElement).setSelectionRange(start, end),
		[prefix.length - 1, prefix.length + original.length + 1],
	);
	await ui.click('Rewrite with George');
	await ui.visible('More formal');
	await ui.visible('Shorter');
	await ui.visible('Clearer');
	expect(sent).toEqual([]);
	await ui.click('Friendlier');
	await ui.visible(original);
	await ui.visible(proposal);
	await expect(editor).toHaveValue(text);
	await ui.click('Copy');
	await ui.visible('Copied');
	expect(await page.evaluate(() => navigator.clipboard.readText())).toBe(proposal);
	await ui.click('Try again');
	await ui.visible(next);
	await expect(editor).toHaveValue(text);
	expect(sent).toEqual(
		[0, 1].map((attempt) => ({ text: original, model: 'qwen3.5:4b', tone: 'friendlier', attempt })),
	);
	await ui.click('Replace');
	await expect(editor).toHaveValue(`${prefix}${next} Last.`);
	await page.keyboard.press('Control+z');
	await expect(editor).toHaveValue(text);
});

test('Gmail replaces an inline range and does not offer a rewrite inside a quoted reply', async ({
	context,
	page,
}) => {
	const sent = await intercept(context, [proposal]);
	const site = 'https://mail.google.com/george-rewrite';
	await page.route(site, (route) =>
		route.fulfill({
			contentType: 'text/html',
			body: '<div contenteditable="true" spellcheck="false"><div id="first">Before. <span>Send <b>the final</b> report.</span> After.</div><div class="gmail_quote">Leave these words alone.</div></div>',
		}),
	);
	await page.goto(site);
	const ui = await tools(page);
	const select = (selector: string) =>
		page.locator(selector).evaluate((node) => {
			const range = document.createRange();
			range.selectNodeContents(node);
			const selection = document.getSelection()!;
			selection.removeAllRanges();
			selection.addRange(range);
		});
	await select('#first span');
	await ui.click('Rewrite with George');
	await ui.click('More formal');
	await ui.visible(proposal);
	await expect(page.locator('#first')).toHaveText(`Before. ${original} After.`);
	await ui.click('Replace');
	await expect(page.locator('#first')).toHaveText(`Before. ${proposal} After.`);
	await select('.gmail_quote');
	await page.evaluate(() => {
		const { promise, resolve } = Promise.withResolvers<number>();
		requestAnimationFrame(() => requestAnimationFrame(resolve));
		return promise;
	});
	expect(await ui.find('Rewrite with George')).toBeUndefined();
	expect(sent).toEqual([{ text: original, tone: 'formal', attempt: 0 }]);
});

test('blocked and offline rewrites cannot replace; changing text invalidates stale results', async ({
	context,
	page,
}) => {
	const sent = await intercept(context, [null, proposal]);
	await page.goto(url);
	const ui = await tools(page);
	const editor = getTextarea(page);
	await editor.fill(original);
	await editor.selectText();
	await ui.click('Rewrite with George');
	await ui.click('Shorter');
	await ui.visible('No safe alternative this time. Try a different style or a shorter selection.');
	expect(await ui.find('Replace')).toBeUndefined();
	await ui.click('Clearer');
	await ui.visible(proposal);
	await editor.evaluate((node) => {
		(node as HTMLTextAreaElement).value = 'A new draft.';
	});
	await expect.poll(() => ui.find('Replace')).toBeUndefined();
	await expect(editor).toHaveValue('A new draft.');
	await editor.selectText();
	await ui.click('Rewrite with George');
	await ui.click('Clearer');
	await ui.visible('George couldn’t reach the local model. Check the server and Ollama.');
	expect(await ui.find('Replace')).toBeUndefined();
	await page.keyboard.press('Escape');
	await expect.poll(() => ui.find('Try again')).toBeUndefined();
	expect(sent.map(({ tone }) => tone)).toEqual(['shorter', 'clearer', 'clearer']);
});

test('Google Docs applies verified native paragraph fixes then rewrites only the selected text', async ({
	context,
	page,
}) => {
	await setStoredDomainStatus(context, 'docs.google.com', true);
	await installModel(context);
	const sent = await intercept(context, [proposal]);
	const site = 'https://docs.google.com/document/d/george-tools/edit';
	const first = 'We had cake for desert. This is an test.';
	const fixed = 'We had cake for dessert. This is a test.';
	await page.route(site, (route) =>
		route.fulfill({
			contentType: 'text/html',
			body: `<!doctype html>
		<div class="kix-appview-editor" id="docs-editor" style="position:relative;width:800px;height:200px">
			<svg width="800" height="200"><rect x="42" y="65" width="510" height="20" data-font-css="16px Arial" fill="transparent" aria-label="${first} ${original}"></rect></svg>
		</div>
		<iframe class="docs-texteventtarget-iframe"></iframe>
		<script>
			const rect = document.querySelector('rect');
			const getText = () => rect.getAttribute('aria-label');
			let range = {start:0,end:0};
			window._docs_annotate_getAnnotatedText = async () => ({
				getText, getSelection: () => [range], setSelection: (start,end) => {range = {start,end};}
			});
			const doc = document.querySelector('iframe').contentDocument;
			doc.body.contentEditable = 'true';
			doc.body.addEventListener('paste', event => {
				const text = getText();
				const replacement = event.clipboardData.getData('text/plain');
				rect.setAttribute('aria-label', text.slice(0,range.start) + replacement + text.slice(range.end));
				range = {start:0,end:0};
			});
		</script>`,
		}),
	);
	await page.goto(site);
	const line = page.locator('#docs-editor rect');
	await page.getByRole('button', { name: 'Fix all (2)' }).click({ timeout: 10000 });
	await expect(line).toHaveAttribute('aria-label', `${fixed} ${original}`);
	const ui = await tools(page);
	await page.evaluate(async (size) => {
		const api = await window._docs_annotate_getAnnotatedText!();
		const end = api.getText().length;
		api.setSelection(end - size, end);
	}, original.length);
	await ui.click('Rewrite with George');
	await ui.click('Friendlier');
	await ui.visible(proposal);
	await expect(line).toHaveAttribute('aria-label', `${fixed} ${original}`);
	await ui.click('Replace');
	await expect(line).toHaveAttribute('aria-label', `${fixed} ${proposal}`);
	expect(sent).toEqual([{ text: original, tone: 'friendlier', attempt: 0 }]);
});

test('turning off local suggestions dismisses an open rewrite and prevents further requests', async ({
	context,
	page,
}) => {
	const sent = await intercept(context, [proposal]);
	await page.goto(url);
	const ui = await tools(page);
	const editor = getTextarea(page);
	await editor.fill(original);
	await editor.selectText();
	await ui.click('Rewrite with George');
	await ui.click('More formal');
	await ui.visible(proposal);
	const worker = await getBackground(context);
	await worker.evaluate(() => chrome.storage.local.set({ localModelEnabled: false }));
	await expect.poll(() => ui.find('Replace')).toBeUndefined();
	await editor.fill('Try a new sentence.');
	await editor.selectText();
	await page.evaluate(() => {
		const { promise, resolve } = Promise.withResolvers<number>();
		requestAnimationFrame(() => requestAnimationFrame(resolve));
		return promise;
	});
	expect(await ui.find('Rewrite with George')).toBeUndefined();
	expect(sent).toHaveLength(1);
});
