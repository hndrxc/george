import type { Page } from '@playwright/test';
import { expect, test } from './fixtures';
import { highlight, installModel, waitForRequest } from './modelTestUtils';
import { clickHarperHighlight, setStoredDomainStatus } from './testUtils';

const cake = 'We had cake for desert.';

async function routeHtml(page: Page, url: string, html: string) {
	await page.route(url, (route) => route.fulfill({ contentType: 'text/html', body: html }));
	await page.goto(url);
}

test.skip(
	({ browserName }) => browserName !== 'chromium',
	'Requires Chromium worker interception.',
);

for (const host of ['outlook.live.com', 'outlook.office.com']) {
	test(`Outlook ${host} highlights a local correction in a spellcheck=false compose box`, async ({
		context,
		page,
	}) => {
		const stub = await installModel(context);
		await setStoredDomainStatus(context, host, true);
		await routeHtml(
			page,
			`https://${host}/mail/george-test/`,
			`<div role="textbox" aria-label="Message body" aria-multiline="true" tabindex="0" contenteditable="true" spellcheck="false" style="min-height: 120px"><div><span>We had cake for </span><span>desert.</span></div></div>`,
		);
		await expect(highlight(page, 'desert')).toBeVisible();
		expect(stub.sentences().map(({ text }) => text)).toEqual([cake]);
	});
}

test('Slack Quill compose box highlights a local correction across nested spans', async ({
	context,
	page,
}) => {
	const stub = await installModel(context);
	await setStoredDomainStatus(context, 'app.slack.com', true);
	await routeHtml(
		page,
		'https://app.slack.com/client/T00000000/C00000000',
		`<div class="ql-container"><div class="ql-editor ql-blank" contenteditable="true" spellcheck="false" role="textbox" aria-multiline="true" aria-label="Message #general" data-placeholder="Message #general"><p><span>We had </span><strong><span>cake</span></strong><span> for </span><em><span>desert</span></em><span>.</span></p></div></div>`,
	);
	await expect(highlight(page, 'desert')).toBeVisible();
	expect(stub.sentences().map(({ text }) => text)).toEqual([cake]);
});

test('Discord Slate compose box highlights a local correction across split leaves', async ({
	context,
	page,
}) => {
	const stub = await installModel(context);
	await setStoredDomainStatus(context, 'discord.com', true);
	await routeHtml(
		page,
		'https://discord.com/channels/123456789012345678/987654321098765432',
		`<div data-slate-editor="true" contenteditable="true" spellcheck="false" role="textbox" aria-multiline="true" aria-label="Message #general"><div data-slate-node="element"><span data-slate-node="text"><span data-slate-leaf="true"><span data-slate-string="true">We had </span></span><span data-slate-leaf="true"><span data-slate-string="true">cake for desert.</span></span></span></div></div>`,
	);
	await expect(highlight(page, 'desert')).toBeVisible();
	expect(stub.sentences().map(({ text }) => text)).toEqual([cake]);
});

test('Gmail highlights and applies a local correction only in the unquoted draft across nested spans', async ({
	context,
	page,
}) => {
	const stub = await installModel(context);
	await setStoredDomainStatus(context, 'mail.google.com', true);
	await routeHtml(
		page,
		'https://mail.google.com/mail/u/0/george-test-reply',
		`<div id="gmail-compose" contenteditable="true" spellcheck="false" role="textbox" aria-label="Message Body" aria-multiline="true" tabindex="0" style="min-height: 120px"><div id="gmail-draft"><span>We had </span><strong><span>cake</span></strong><span> for </span><em><span>desert</span></em><span>.</span></div><div id="gmail-quote" class="gmail_quote"><div>On Tuesday, Sam wrote:</div><blockquote><div>We had pie for desert.</div></blockquote></div></div>`,
	);
	await expect(highlight(page, 'desert')).toBeVisible();
	await expect(highlight(page, 'desert')).toHaveCount(1);
	expect(stub.sentences().map(({ text }) => text)).toEqual([cake]);
	expect(await clickHarperHighlight(page, 'desert')).toBe(true);
	await page.getByTitle('Click to replace "desert" with "dessert"').click();
	await expect(page.locator('#gmail-draft')).toHaveText('We had cake for dessert.');
	await expect(page.locator('#gmail-quote')).toContainText('We had pie for desert.');
	await expect(page.locator('#gmail-quote')).not.toContainText('dessert');
	await expect(highlight(page, 'desert')).toHaveCount(0);
});

const GOOGLE_DOCS_URL = 'https://docs.google.com/document/d/george-local-model-test/edit';
const docsFirst = 'We had cake for lunch today.';
const docsMiddle = 'We had pie for desert.';
const docsMiddleEdited = 'We had cake for desert.';
const docsLast = 'We shared coffee after dinner.';
const docsLastEdited = 'We shared tea after dinner.';

async function updateDocs(page: Page, middle: string, last: string) {
	await page.evaluate(
		(lines) => {
			const svg = document.querySelector('#docs-editor svg')!;
			svg.replaceChildren(
				...lines.map((line, i) => {
					const rect = document.createElementNS('http://www.w3.org/2000/svg', 'rect');
					rect.setAttribute('x', '48');
					rect.setAttribute('y', String(48 + i * 24));
					rect.setAttribute('width', String(line.length * 8));
					rect.setAttribute('height', '18');
					rect.setAttribute('fill', 'transparent');
					rect.setAttribute('aria-label', line);
					rect.setAttribute('data-font-css', '16px Arial');
					return rect;
				}),
			);
		},
		[docsFirst, middle, last],
	);
}

test('Google Docs sends only the edited middle sentence and carries updated context forward', async ({
	context,
	page,
}) => {
	const stub = await installModel(context);
	await setStoredDomainStatus(context, 'docs.google.com', true);

	await routeHtml(
		page,
		GOOGLE_DOCS_URL,
		`
		<div id="docs-editor" class="kix-appview-editor" style="position:relative;width:900px;height:240px">
			<svg width="900" height="240"></svg>
		</div>
		<script>
			window._docs_annotate_getAnnotatedText = async (id) => {
				if (!id) throw new Error('Missing extension id');
				return {
					getText: () => Array.from(document.querySelectorAll('#docs-editor rect'), rect => rect.getAttribute('aria-label')).join(' '),
					getSelection: () => [{ start: 0, end: 0 }]
				};
			};
		</script>`,
	);
	await updateDocs(page, docsMiddle, docsLast);
	await expect(page.locator('#harper-google-docs-target')).toHaveAttribute(
		'data-harper-gdocs-source',
		'logical',
		{ timeout: 10000 },
	);
	await expect(highlight(page, 'desert')).toBeVisible();
	await waitForRequest(stub, (sentence) => sentence.text === docsMiddle);
	expect(stub.sentences().map(({ text, before }) => [text, before])).toEqual([
		[docsFirst, ''],
		[docsMiddle, docsFirst],
		[docsLast, docsMiddle],
	]);

	await updateDocs(page, docsMiddleEdited, docsLast);
	await waitForRequest(
		stub,
		(sentence) => sentence.text === docsMiddleEdited && sentence.before === docsFirst,
	);
	await expect(highlight(page, 'desert')).toBeVisible();

	await updateDocs(page, docsMiddleEdited, docsLastEdited);
	await waitForRequest(
		stub,
		(sentence) => sentence.text === docsLastEdited && sentence.before === docsMiddleEdited,
	);
	expect(stub.sentences().map(({ text, before }) => [text, before])).toEqual([
		[docsFirst, ''],
		[docsMiddle, docsFirst],
		[docsLast, docsMiddle],
		[docsMiddleEdited, docsFirst],
		[docsLastEdited, docsMiddleEdited],
	]);
	await expect(highlight(page, 'desert')).toHaveCount(1);
});
