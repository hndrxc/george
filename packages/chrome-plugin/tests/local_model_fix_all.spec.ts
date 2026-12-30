import { expect, test } from './fixtures';
import { highlight, installModel } from './modelTestUtils';
import { getTextarea } from './testUtils';

test.skip(
	({ browserName }) => browserName !== 'chromium',
	'Requires Chromium worker interception.',
);

test('one click fixes only the caret paragraph in a textarea', async ({ context, page }) => {
	await installModel(context);
	await page.goto('http://localhost:8081/simple_textarea.html');
	const editor = getTextarea(page);
	const first = 'We had cake for desert. This is an test.';
	const second = 'We had pie for desert. This is an test.';
	await editor.fill(`${first}\n${second}`);
	await expect(highlight(page, 'desert')).toHaveCount(2);
	await expect(highlight(page, 'an')).toHaveCount(2);

	await editor.evaluate((element) => {
		const textarea = element as HTMLTextAreaElement;
		textarea.focus();
		textarea.setSelectionRange(10, 10);
	});

	const button = page.getByRole('button', { name: /^Fix all \(\d+\)/ });
	await expect(button).toBeVisible();
	await expect(button).toHaveAccessibleName('Fix all (2)');
	await expect(button).toHaveAttribute('title', /paragraph/);

	await button.click();

	await expect(editor).toHaveValue(
		'We had cake for dessert. This is a test.\nWe had pie for desert. This is an test.',
	);
	await expect(button).toBeHidden();
});

test('one click fixes only the caret paragraph in a contenteditable', async ({ context, page }) => {
	await installModel(context);
	const secondText = 'We had pie for desert. This is an test.';
	await page.route('http://localhost:8081/fix_all_editable.html', (route) =>
		route.fulfill({
			contentType: 'text/html',
			body: `<!doctype html><html><body><div id="editor" contenteditable="true" spellcheck="true"><div>We had <strong>cake</strong> for desert. This is an test.</div><div>${secondText}</div></div></body></html>`,
		}),
	);
	await page.goto('http://localhost:8081/fix_all_editable.html');
	const editor = page.locator('#editor');
	await expect(highlight(page, 'desert')).toHaveCount(2);
	await expect(highlight(page, 'an')).toHaveCount(2);

	await page.evaluate(() => {
		const root = document.querySelector('#editor') as HTMLElement;
		const paragraph = root.firstElementChild as HTMLElement;
		root.focus();
		const text = paragraph.firstChild as Text;
		const selection = window.getSelection()!;
		const range = document.createRange();
		range.setStart(text, 2);
		range.collapse(true);
		selection.removeAllRanges();
		selection.addRange(range);
	});

	const button = page.getByRole('button', { name: /^Fix all \(\d+\)/ });
	await expect(button).toBeVisible();
	await expect(button).toHaveAccessibleName('Fix all (2)');
	await expect(button).toHaveAttribute('title', /paragraph/);

	await button.click();

	await expect
		.poll(async () =>
			page.evaluate(() =>
				Array.from(document.querySelector('#editor')!.children).map((child) => child.textContent),
			),
		)
		.toEqual(['We had cake for dessert. This is a test.', secondText]);
	await expect(page.locator('#editor strong')).toHaveText('cake');
	await expect(button).toBeHidden();
});
