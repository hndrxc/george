import { expect, test } from './fixtures';
import { desertEdits, highlight, installModel, waitForRequest } from './modelTestUtils';
import {
	clickHarperHighlight,
	getBackground,
	getHarperSuggestionRows,
	getTextarea,
	waitForHighlightsToSettle,
} from './testUtils';

const cake = 'We had cake for desert.';
const pie = 'We had pie for desert.';

test.skip(
	({ browserName }) => browserName !== 'chromium',
	'Requires Chromium worker interception.',
);

test.beforeEach(async ({ page }) => {
	await page.goto('http://localhost:8081/simple_textarea.html');
});

test('Gmail checks the new reply but not the quoted message', async ({ context, page }) => {
	const stub = await installModel(context);
	const url = 'https://mail.google.com/george-test-reply';
	await page.route(url, (route) =>
		route.fulfill({
			contentType: 'text/html',
			body: `<div contenteditable="true" spellcheck="false"><div>${cake}</div><div class="gmail_quote"><blockquote>${pie}</blockquote></div></div>`,
		}),
	);
	await page.goto(url);
	await expect(highlight(page, 'desert')).toBeVisible();
	expect(stub.sentences().map(({ text }) => text)).toEqual([cake]);
});

test('Harper stays immediate while model requests are held', async ({ context, page }) => {
	const stub = await installModel(context, { hold: true });
	const editor = getTextarea(page);
	await editor.fill(`${cake}\nThis is an test.`);
	await expect(highlight(page, 'an')).toBeVisible();
	await waitForRequest(stub, (s) => s.text.includes('desert'));
	expect(await highlight(page, 'desert').count()).toBe(0);

	await editor.pressSequentially(' A mistaek.');
	await expect(highlight(page, 'mistaek')).toBeVisible();
	expect(await highlight(page, 'desert').count()).toBe(0);

	stub.release();
	await expect(highlight(page, 'desert')).toBeVisible();
	await expect(highlight(page, 'mistaek')).toBeVisible();
});

test('Harper stays immediate when the model server is unreachable', async ({ context, page }) => {
	const stub = await installModel(context, { abort: true });
	const editor = getTextarea(page);
	await editor.fill(`${cake}\nThis is an test.`);
	await expect(highlight(page, 'an')).toBeVisible();
	await waitForRequest(stub, (s) => s.text.includes('desert'));
	await waitForHighlightsToSettle(page);
	expect(await highlight(page, 'desert').count()).toBe(0);
	await expect(editor).toHaveValue(`${cake}\nThis is an test.`);
});

test('Model requests wait for the text to stabilize', async ({ context, page }) => {
	const stub = await installModel(context);
	const editor = getTextarea(page);
	await editor.fill('We had cake for desert');
	await editor.pressSequentially('.');
	const typedAt = Date.now();
	await waitForRequest(stub, (s) => s.text.includes('desert'));
	expect(Date.now() - typedAt).toBeGreaterThanOrEqual(750);
	await expect(highlight(page, 'desert')).toBeVisible();
});

test('Responses for changed sentences are dropped', async ({ context, page }) => {
	const stub = await installModel(context, { hold: true });
	const editor = getTextarea(page);
	await editor.fill(cake);
	await waitForRequest(stub, (s) => s.text.trim() === cake);
	await editor.fill(pie);
	stub.release();
	await expect(highlight(page, 'desert')).toBeVisible();
	await waitForHighlightsToSettle(page);
	expect(await page.locator('#harper-highlight').count()).toBe(1);
	expect(await clickHarperHighlight(page, 'desert')).toBe(true);
	await page.getByTitle('Click to replace "desert" with "dessert"').click();
	await expect(editor).toHaveValue('We had pie for dessert.');
});

test('Identical sentences shifted by earlier text keep the right span', async ({
	context,
	page,
}) => {
	const stub = await installModel(context, { hold: true });
	const editor = getTextarea(page);
	await editor.fill(cake);
	await waitForRequest(stub, (s) => s.text.trim() === cake);
	const prefix = 'We like warm pie today. ';
	await editor.fill(prefix + cake);
	stub.release();
	await expect(highlight(page, 'desert')).toBeVisible();
	await waitForHighlightsToSettle(page);
	expect(await page.locator('#harper-highlight').count()).toBe(1);
	expect(await clickHarperHighlight(page, 'desert')).toBe(true);
	await page.getByTitle('Click to replace "desert" with "dessert"').click();
	await expect(editor).toHaveValue(`${prefix}We had cake for dessert.`);
});

test('Deduplicates identical text and context in a batch, including short context but not short targets', async ({
	context,
	page,
}) => {
	const stub = await installModel(context);
	const editor = getTextarea(page);
	await editor.fill(`Try this. ${cake}\nTry this. ${cake}`);
	await expect(highlight(page, 'desert')).toHaveCount(2);
	expect(stub.sentences().map(({ text, before }) => [text, before])).toEqual([[cake, 'Try this.']]);

	await editor.fill(`Try this. ${cake}\nTry this. ${pie}`);
	await waitForRequest(stub, (s) => s.text === pie);
	await expect(highlight(page, 'desert')).toHaveCount(2);
	expect(stub.sentences().map(({ text }) => text)).toEqual([cake, pie]);
});

test('Changing the preceding sentence does not resend or misplace the following sentence', async ({
	context,
	page,
}) => {
	const stub = await installModel(context);
	const editor = getTextarea(page);
	const before = 'We like warm pie today.';
	const after = 'We really like warm pie today.';
	const cakeSentences = () => stub.sentences().filter(({ text }) => text === cake);
	await editor.fill(`${before} ${cake}`);
	await expect(highlight(page, 'desert')).toBeVisible();
	expect(cakeSentences()).toHaveLength(1);

	await editor.fill(`${after} ${cake}`);
	await expect(highlight(page, 'desert')).toBeVisible();
	await waitForRequest(stub, (s) => s.text === after);
	expect(cakeSentences()).toHaveLength(1);
	expect(await page.locator('#harper-highlight').count()).toBe(1);
	expect(await clickHarperHighlight(page, 'desert')).toBe(true);
	await page.getByTitle('Click to replace "desert" with "dessert"').click();
	await expect(editor).toHaveValue(`${after} We had cake for dessert.`);
});

test('Identical sentences keep separate context-specific spans', async ({ context, page }) => {
	const stub = await installModel(context, {
		respond: (sentence) => {
			if (!sentence.text.includes('desert')) return [];
			const at = sentence.text.indexOf('desert');
			return [
				{
					start: at,
					end: at + 6,
					replacement: sentence.before?.includes('Bananas') ? 'pudding' : 'dessert',
				},
			];
		},
	});
	const editor = getTextarea(page);
	const apples = 'Apples grow in sunny orchards.';
	const bananas = 'Bananas grow in sunny orchards.';
	await editor.fill(`${apples} ${cake} ${bananas} ${cake}`);
	await expect(highlight(page, 'desert')).toHaveCount(2);
	expect(
		stub
			.sentences()
			.filter(({ text }) => text === cake)
			.map(({ before }) => before),
	).toEqual([apples, bananas]);

	expect(await clickHarperHighlight(page, 'desert')).toBe(true);
	await page.getByTitle('Click to replace "desert" with "dessert"').click();
	await expect(editor).toHaveValue(`${apples} We had cake for dessert. ${bananas} ${cake}`);
	await expect(highlight(page, 'desert')).toHaveCount(1);

	expect(await clickHarperHighlight(page, 'desert')).toBe(true);
	await page.getByTitle('Click to replace "desert" with "pudding"').click();
	await expect(editor).toHaveValue(
		`${apples} We had cake for dessert. ${bananas} We had cake for pudding.`,
	);
});

test('UTF-16 offsets land on the intended word and apply undoes cleanly', async ({
	context,
	page,
}) => {
	await installModel(context);
	const editor = getTextarea(page);
	const prefix = '\u{1D11E} We like warm pie today. ';
	await editor.fill(prefix + cake);
	await expect(highlight(page, 'desert')).toBeVisible();
	expect(await clickHarperHighlight(page, 'desert')).toBe(true);
	await page.getByTitle('Click to replace "desert" with "dessert"').click();
	await expect(editor).toHaveValue(`${prefix}We had cake for dessert.`);
	await expect(editor).toBeFocused();
	await page.keyboard.press('Control+z');
	await expect(editor).toHaveValue(prefix + cake);
});

test('Insertions are widened and deletions apply in place', async ({ context, page }) => {
	await installModel(context, {
		respond: (sentence) => {
			if (sentence.text.includes('cat')) {
				const at = sentence.text.indexOf('cat');
				return [{ start: at, end: at, replacement: 'big ' }];
			}
			if (sentence.text.includes('blue')) {
				const at = sentence.text.indexOf('blue');
				return [{ start: at, end: at + 5, replacement: '' }];
			}
			return desertEdits(sentence);
		},
	});
	const editor = getTextarea(page);
	await editor.fill('I saw the cat today.');
	await expect(page.locator('#harper-highlight').first()).toBeVisible();
	expect(await clickHarperHighlight(page)).toBe(true);
	await getHarperSuggestionRows(page).first().click();
	await expect(editor).toHaveValue('I saw the big cat today.');

	await editor.fill('We saw a blue boat today.');
	await expect(highlight(page, 'blue ')).toBeVisible();
	expect(await clickHarperHighlight(page, 'blue ')).toBe(true);
	await page.getByTitle('Click to remove "blue "').click();
	await expect(editor).toHaveValue('We saw a boat today.');
});

test('Model edits overlapping Harper lints are suppressed', async ({ context, page }) => {
	const stub = await installModel(context, {
		respond: (sentence) => {
			if (sentence.text.includes('an test')) {
				const at = sentence.text.indexOf('an');
				return [{ start: at, end: at + 2, replacement: 'a' }];
			}
			return desertEdits(sentence);
		},
	});
	const editor = getTextarea(page);
	await editor.fill(`This is an test. ${cake}`);
	await waitForRequest(stub, (s) => s.text.includes('an test'));
	await expect(highlight(page, 'desert')).toBeVisible();
	await waitForHighlightsToSettle(page);
	expect(await highlight(page, 'an').count()).toBe(1);
	expect(await page.locator('#harper-highlight').count()).toBe(2);
});

test('Ignoring a model suggestion suppresses only that sentence on recheck', async ({
	context,
	page,
}) => {
	await installModel(context);
	const editor = getTextarea(page);
	await editor.fill(cake);
	await expect(highlight(page, 'desert')).toBeVisible();
	expect(await clickHarperHighlight(page, 'desert')).toBe(true);
	await page.getByTitle('Ignore this lint').click();
	await expect(highlight(page, 'desert')).toHaveCount(0);
	await expect(editor).toHaveValue(cake);

	await page.reload();
	await editor.fill(`${cake}\n${pie}`);
	await expect(highlight(page, 'desert')).toBeVisible();
	await waitForHighlightsToSettle(page);
	expect(await highlight(page, 'desert').count()).toBe(1);
	expect(await clickHarperHighlight(page, 'desert')).toBe(true);
	await page.getByTitle('Click to replace "desert" with "dessert"').click();
	await expect(editor).toHaveValue(`${cake}\nWe had pie for dessert.`);
});

test('Disabling the model rule persists independently of Harper', async ({ context, page }) => {
	const stub = await installModel(context);
	const background = await getBackground(context);
	const settings = () =>
		background.evaluate(() =>
			chrome.storage.local.get([
				'lintConfig',
				'ignoredLints',
				'localModelIgnoredHashes',
				'localModelEnabled',
			]),
		);
	const before = await settings();
	const editor = getTextarea(page);
	await editor.fill(cake);
	await expect(highlight(page, 'desert')).toBeVisible();
	expect(await clickHarperHighlight(page, 'desert')).toBe(true);
	await page.getByTitle('Disable the LocalModel rule').click();
	const disabled = { ...before, localModelEnabled: false };
	await expect.poll(settings).toEqual(disabled);
	await expect(highlight(page, 'desert')).toHaveCount(0);

	await page.reload();
	const sentBeforeReload = stub.sentences().length;
	await editor.fill(`${pie}\nThis is an test.`);
	await expect(highlight(page, 'an')).toBeVisible();
	await editor.pressSequentially(' A mistaek.');
	await expect(highlight(page, 'mistaek')).toBeVisible();
	await waitForHighlightsToSettle(page);
	expect(await highlight(page, 'desert').count()).toBe(0);
	expect(stub.sentences().length).toBe(sentBeforeReload);
	expect(await settings()).toEqual(disabled);
});
