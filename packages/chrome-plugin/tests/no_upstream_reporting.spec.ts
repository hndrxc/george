import type { BrowserContext } from '@playwright/test';
import { expect, test } from './fixtures';
import {
	clickHarperHighlight,
	getTextarea,
	openExtensionPage,
	replaceEditorContent,
} from './testUtils';

async function trackUpstream(context: BrowserContext) {
	const upstream: string[] = [];
	await context.route(
		/^https?:\/\/(?:writewithharper\.com|fonts\.googleapis\.com|fonts\.gstatic\.com)\//,
		(route) => {
			upstream.push(route.request().url());
			return route.abort();
		},
	);
	return upstream;
}

test('inline correction has no rating or report controls and sends nothing upstream', async ({
	context,
	page,
}) => {
	const upstream = await trackUpstream(context);
	await page.goto('http://localhost:8081/simple_textarea.html');
	await replaceEditorContent(getTextarea(page), 'This is an test.');
	expect(await clickHarperHighlight(page)).toBe(true);
	await expect(page.locator('.harper-row').first()).toBeVisible();

	await expect(page.getByRole('button', { name: 'Report', exact: true })).toHaveCount(0);
	await expect(page.getByRole('radio')).toHaveCount(0);
	await expect(page.locator('.harper-feedback, .harper-report-link')).toHaveCount(0);

	await page.locator('.harper-row').first().click();
	await expect(getTextarea(page)).toHaveValue('This is a test.');
	expect(upstream).toEqual([]);
});

test('popup shows George branding directly, with no review or report controls and no upstream traffic', async ({
	browserName,
	context,
	page,
}) => {
	test.skip(
		browserName === 'firefox',
		'Firefox does not expose the extension popup URL in the fixture.',
	);
	const upstream = await trackUpstream(context);
	await openExtensionPage(context, page, 'popup.html');

	await expect(page.getByText('George', { exact: true }).first()).toBeVisible();
	await expect(page.getByText(/\b\d+\.\d+\.\d+\b/).first()).toBeVisible();
	await expect(page.getByText(/Powered by Harper/)).toBeVisible();
	await expect(page.getByRole('button', { name: 'Settings', exact: true })).toBeVisible();
	await expect(page.getByRole('button', { name: /^Turn George (off|on)\b/ })).toBeVisible();
	await expect(page.getByRole('switch', { name: 'Local suggestions' })).toBeVisible();
	await expect(page.getByLabel('Model', { exact: true })).toBeVisible();

	await expect(page.getByRole('button', { name: /report/i })).toHaveCount(0);
	await expect(page.getByText(/Enjoying (George|Harper)/)).toHaveCount(0);
	expect(upstream).toEqual([]);
});
