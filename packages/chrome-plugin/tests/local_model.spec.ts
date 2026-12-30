import { errors, type Page } from '@playwright/test';
import { expect, test } from './fixtures';
import { clickHarperHighlight, getBackground, getTextarea } from './testUtils';

const cake = 'We had cake for desert.';
const pie = 'We had pie for desert.';
const modelDelay = 2000;

function highlight(page: Page, text: string) {
	return page.locator(`#harper-highlight[data-problem-text="${text}"]`);
}

test.beforeEach(async ({ page }) => {
	await page.goto('http://localhost:8081/simple_textarea.html');
});

test('Harper keeps checking new typing while the local suggestion is pending', async ({ page }) => {
	const editor = getTextarea(page);
	const desert = highlight(page, 'desert');
	const start = performance.now();
	await editor.fill(`${cake}\nThis is an test.`);
	await expect(highlight(page, 'an')).toBeVisible({ timeout: modelDelay });
	expect(await desert.count()).toBe(0);

	await editor.pressSequentially(' A mistaek.');
	await expect(highlight(page, 'mistaek')).toBeVisible({ timeout: modelDelay });
	expect(await desert.count()).toBe(0);
	await expect(desert).toBeVisible();
	expect(performance.now() - start).toBeGreaterThanOrEqual(modelDelay);
	await expect(highlight(page, 'mistaek')).toBeVisible();
});

test('Only the current text gets a local correction, with native textarea undo', async ({
	page,
}) => {
	const editor = getTextarea(page);
	await editor.fill(`${cake}\nThis is an test.`);
	await expect(highlight(page, 'an')).toBeVisible();
	expect(await highlight(page, 'desert').count()).toBe(0);

	const prefix = '\u{1D11E} We had cake for dinner.\nWe like desert.\nWe visited two deserts.\n';
	await editor.fill(prefix + pie);
	await expect(highlight(page, 'desert')).toHaveCount(1);
	expect(await clickHarperHighlight(page, 'desert')).toBe(true);
	await page.getByTitle('Click to replace "desert" with "dessert"').click();
	await expect(editor).toHaveValue(`${prefix}We had pie for dessert.`);
	await expect(editor).toBeFocused();
	await page.keyboard.press('Control+z');
	await expect(editor).toHaveValue(prefix + pie);
});

test('Ignoring a local suggestion suppresses only that sentence on recheck', async ({ page }) => {
	const editor = getTextarea(page);
	await editor.fill(cake);
	expect(await clickHarperHighlight(page, 'desert')).toBe(true);
	await page.getByTitle('Ignore this lint').click();
	await expect(highlight(page, 'desert')).toHaveCount(0);
	await expect(editor).toHaveValue(cake);

	await page.reload();
	await editor.fill(`${cake}\n${pie}`);
	await expect(highlight(page, 'desert')).toHaveCount(1);
	expect(await clickHarperHighlight(page, 'desert')).toBe(true);
	await page.getByTitle('Click to replace "desert" with "dessert"').click();
	await expect(editor).toHaveValue(`${cake}\nWe had pie for dessert.`);
});

test('Disabling the local rule persists independently of Harper', async ({
	browserName,
	context,
	page,
}) => {
	test.skip(browserName === 'firefox', 'Firefox does not expose the extension service worker.');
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
	expect(await clickHarperHighlight(page, 'desert')).toBe(true);
	await page.getByTitle('Disable the LocalModel rule').click();
	const disabled = { ...before, localModelEnabled: false };
	await expect.poll(settings).toEqual(disabled);
	await expect(highlight(page, 'desert')).toHaveCount(0);

	await page.reload();
	await editor.fill(`${pie}\nThis is an test.`);
	await expect(highlight(page, 'an')).toBeVisible();
	await expect(highlight(page, 'desert').waitFor({ timeout: modelDelay + 1000 })).rejects.toThrow(
		errors.TimeoutError,
	);
	expect(await settings()).toEqual(disabled);
});
