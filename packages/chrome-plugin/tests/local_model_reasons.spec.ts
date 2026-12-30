import type { Page } from '@playwright/test';
import type { ModelEdit, ModelSentence } from '../src/protocol';
import { expect, test } from './fixtures';
import { desertEdits, highlight, installModel, waitForRequest } from './modelTestUtils';
import { clickHarperHighlight, getHarperSuggestionRows, getTextarea } from './testUtils';

test.skip(
	({ browserName }) => browserName !== 'chromium',
	'Requires Chromium worker interception.',
);

test.beforeEach(async ({ page }) => {
	await page.goto('http://localhost:8081/simple_textarea.html');
});

function replaceWord(sentence: ModelSentence, from: string, to: string): ModelEdit[] {
	const at = sentence.text.indexOf(from);
	return at < 0 ? [] : [{ start: at, end: at + from.length, replacement: to }];
}

async function expectCard(page: Page, problemText: string, kind: string, message: string) {
	await expect(highlight(page, problemText)).toBeVisible();
	expect(await clickHarperHighlight(page, problemText)).toBe(true);
	await getHarperSuggestionRows(page).first().hover();
	await expect(page.locator('#harper-kind')).toHaveText(kind);
	await expect(page.locator('.harper-body')).toHaveText(message);
}

test('Labels an inserted word as a missing word', async ({ context, page }) => {
	const stub = await installModel(context, {
		respond: (sentence) => {
			const at = sentence.text.indexOf('finished');
			return at < 0 ? [] : [{ start: at, end: at, replacement: 'already ' }];
		},
	});
	const editor = getTextarea(page);
	await editor.fill('She has finished her homework today.');
	await waitForRequest(stub, (s) => s.text.includes('finished'));
	await expectCard(page, 'finished', 'Missing word', 'Add the missing word.');
});

test('Labels an inserted comma as missing punctuation', async ({ context, page }) => {
	const stub = await installModel(context, {
		respond: (sentence) => {
			const dinner = sentence.text.indexOf('dinner');
			return dinner < 0
				? []
				: [{ start: dinner + 'dinner'.length, end: dinner + 6, replacement: ',' }];
		},
	});
	const editor = getTextarea(page);
	await editor.fill('After dinner we watched a movie tonight.');
	await waitForRequest(stub, (s) => s.text.includes('dinner'));
	await expectCard(page, 'dinner', 'Missing punctuation', 'Add the missing punctuation.');
});

test('Labels a deleted repeated word as a repeated word', async ({ context, page }) => {
	const stub = await installModel(context, {
		respond: (sentence) => {
			const first = sentence.text.indexOf('work');
			const at = sentence.text.indexOf('work', first + 4);
			return at < 0 ? [] : [{ start: at, end: at + 5, replacement: '' }];
		},
	});
	const editor = getTextarea(page);
	await editor.fill('We need to work work tomorrow morning.');
	await waitForRequest(stub, (s) => s.text.includes('work work'));
	await expectCard(page, 'work ', 'Repeated word', 'Remove the repeated word.');
});

test('Labels a deleted word that is not repeated as an unneeded word', async ({
	context,
	page,
}) => {
	const stub = await installModel(context, {
		respond: (sentence) => replaceWord(sentence, 'blue ', ''),
	});
	const editor = getTextarea(page);
	await editor.fill('We saw a blue boat today.');
	await waitForRequest(stub, (s) => s.text.includes('blue'));
	await expectCard(page, 'blue ', 'Unneeded word', 'Remove the unneeded word.');
});

test('Labels a clear verb pair swap as verb agreement', async ({ context, page }) => {
	const stub = await installModel(context, {
		respond: (sentence) => {
			const spaced = sentence.text.indexOf(' is ');
			return spaced < 0 ? [] : [{ start: spaced + 1, end: spaced + 3, replacement: 'are' }];
		},
	});
	const editor = getTextarea(page);
	await editor.fill('The cats is sleeping on the porch.');
	await waitForRequest(stub, (s) => s.text.includes('cats is'));
	await expectCard(page, 'is', 'Verb agreement', 'Make the verb agree with its subject.');
});

test('Labels a case-only change as capitalization', async ({ context, page }) => {
	const stub = await installModel(context, {
		respond: (sentence) => replaceWord(sentence, 'rose', 'Rose'),
	});
	const editor = getTextarea(page);
	await editor.fill('I met rose near the library.');
	await waitForRequest(stub, (s) => s.text.includes('rose'));
	await expectCard(page, 'rose', 'Capitalization', 'Fix the capitalization.');
});

test('Labels an inserted sentence break as a run-on sentence', async ({ context, page }) => {
	const stub = await installModel(context, {
		respond: (sentence) => {
			const at = sentence.text.indexOf(' we ');
			return at < 0 ? [] : [{ start: at, end: at + 3, replacement: '. We' }];
		},
	});
	const editor = getTextarea(page);
	await editor.fill('The rain stopped we went outside for a walk.');
	await waitForRequest(stub, (s) => s.text.includes('stopped we'));
	await expectCard(page, ' we', 'Run-on sentence', 'Split this into two sentences.');
	await getHarperSuggestionRows(page).first().click();
	await expect(editor).toHaveValue('The rain stopped. We went outside for a walk.');
});

test('Falls back to word choice for a different word', async ({ context, page }) => {
	const stub = await installModel(context, { respond: desertEdits });
	const editor = getTextarea(page);
	await editor.fill('We had cake for desert.');
	await waitForRequest(stub, (s) => s.text.includes('desert'));
	await expectCard(page, 'desert', 'Word Choice', 'Use a different word here.');
});
