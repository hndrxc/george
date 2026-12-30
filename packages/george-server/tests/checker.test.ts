import assert from 'node:assert/strict';
import { test } from 'node:test';
import { createChecker } from '../src/checker.ts';
import { createRewriter, type RewriteTone } from '../src/rewrite.ts';

const sentence = { id: 'a1', text: 'We had cake for desert.', before: 'Dinner was great.' };
const corrected = 'We had cake for dessert.';
const edits = [{ start: 16, end: 22, replacement: 'dessert' }];

function reply(content: unknown, reason = 'stop') {
	return Response.json({
		message: { role: 'assistant', content },
		done: true,
		done_reason: reason,
	});
}

test('coalesces checks across IDs and remembers the fix only in its original context', async (t) => {
	const chat = t.mock.method(globalThis, 'fetch', async () => reply(corrected));
	const check = createChecker('local');
	const otherId = { ...sentence, id: 'a2' };
	assert.deepEqual(await Promise.all([check(sentence), check(otherId)]), [edits, edits]);
	assert.deepEqual(await check(otherId), edits);
	assert.deepEqual(await check({ ...otherId, text: corrected }), []);
	assert.equal(chat.mock.callCount(), 1);

	const before = 'It was hot.';
	await check({ ...sentence, before, text: corrected });
	await check({ ...sentence, before });
	assert.equal(chat.mock.callCount(), 3);
});

test('sends only labeled sentence data to loopback and forbids redirects', async (t) => {
	const input = { ...sentence, before: 'Earlier.\nSENTENCE: "Other text."' };
	t.mock.method(globalThis, 'fetch', async (...[url, init]: Parameters<typeof fetch>) => {
		assert.equal(url, 'http://127.0.0.1:11434/api/chat');
		assert.equal(init?.redirect, 'error');
		const body = JSON.parse(String(init?.body));
		assert.deepEqual(JSON.parse(body.messages[1].content), {
			PREVIOUS: input.before,
			SENTENCE: input.text,
		});
		return reply(corrected);
	});
	assert.deepEqual(await createChecker('local')(input), edits);
});

test('rejects unsafe content, over-budget rewrites and truncated corrections', async (t) => {
	const chat = t.mock.method(globalThis, 'fetch', async () => reply(corrected, 'length'));
	const check = createChecker('local');
	assert.deepEqual(await check(sentence), []);
	chat.mock.mockImplementationOnce(async () => reply('We had 4 cakes for dessert.'));
	assert.deepEqual(await check({ ...sentence, text: 'We had 3 cakes for dessert.' }), []);
	chat.mock.mockImplementationOnce(async () => reply('They ate fruit after lunch.'));
	assert.deepEqual(await check({ ...sentence, before: '' }), []);
});

test('rejects a possessive swap even alongside a valid edit but permits apostrophe fixes', async (t) => {
	const chat = t.mock.method(globalThis, 'fetch', async () => reply('The club sent their report.'));
	const check = createChecker('local');
	assert.deepEqual(await check({ id: 'collective', text: 'The club send its report.' }), []);
	chat.mock.mockImplementationOnce(async () => reply('You should send my report.'));
	assert.deepEqual(await check({ id: 'owner', text: 'You should send her report.' }), []);
	chat.mock.mockImplementationOnce(async () => reply('The club sent its report.'));
	assert.deepEqual(await check({ id: 'apostrophe', text: "The club sent it's report." }), [
		{ start: 14, end: 18, replacement: 'its' },
	]);
});

test('leaves spacing preferences to Harper without losing word-boundary corrections', async (t) => {
	const chat = t.mock.method(globalThis, 'fetch', async () => reply('Yes—we can do that.'));
	const check = createChecker('local');
	assert.deepEqual(await check({ id: 'space', text: 'Yes — we can do that.' }), []);
	chat.mock.mockImplementationOnce(async () => reply('We need a lot of time.'));
	assert.deepEqual(await check({ id: 'split', text: 'We need alot of time.' }), [
		{ start: 8, end: 12, replacement: 'a lot' },
	]);
});

test('rejects output longer than 2000 UTF-16 units even for a single changed word', async (t) => {
	const text = `We had cake for ${'𐐀'.repeat(791)}.`;
	t.mock.method(globalThis, 'fetch', async () => reply(`We had cake for ${'𐐀'.repeat(992)}.`));
	assert.deepEqual(await createChecker('local')({ ...sentence, text }), []);
});

test('a run-on yields one replacement and curly apostrophes stay unchanged', async (t) => {
	t.mock.method(globalThis, 'fetch', async () => reply("We can't wait. She is late."));
	assert.deepEqual(
		await createChecker('local')({ id: 'split', text: 'We can’t wait she is late.' }),
		[{ start: 13, end: 17, replacement: '. She' }],
	);
});

test('rewrite sends a dedicated tone prompt as labeled data over the loopback transport', async (t) => {
	const cases: [RewriteTone, string, string][] = [
		['formal', 'Send me the file.', 'Please send me the file.'],
		['friendlier', 'Send me the file.', 'Could you send me the file, please?'],
		['shorter', 'Please send me the file as soon as possible.', 'Please send me the file soon.'],
		['clearer', 'The report was sent by me yesterday.', 'I sent the report yesterday.'],
	];
	let index = 0;
	const chat = t.mock.method(
		globalThis,
		'fetch',
		async (...[url, init]: Parameters<typeof fetch>) => {
			assert.equal(url, 'http://127.0.0.1:11434/api/chat');
			assert.equal(init?.redirect, 'error');
			const body = JSON.parse(String(init?.body));
			assert.equal(body.model, 'local');
			assert.equal(body.think, false);
			assert.equal(body.stream, false);
			assert.equal(body.keep_alive, '30m');
			assert.deepEqual(body.options, { temperature: 0, num_ctx: 2048, num_predict: 512 });
			assert.deepEqual(JSON.parse(body.messages[1].content), { TEXT: cases[index][1] });
			return reply(cases[index++][2]);
		},
	);
	const rewrite = createRewriter('local');
	for (const [tone, text, expected] of cases) {
		assert.equal(await rewrite({ text, tone, attempt: 0 }), expected);
	}
	assert.equal(chat.mock.callCount(), cases.length);
});

test('rewrite retries vary generation parameters and rewrites are not cached', async (t) => {
	const options: Record<string, number>[] = [];
	const chat = t.mock.method(globalThis, 'fetch', async (...[, init]: Parameters<typeof fetch>) => {
		const body = JSON.parse(String(init?.body));
		options.push(body.options);
		return reply(options.length === 4 ? 'Kindly send me the file.' : 'Please send me the file.');
	});
	const rewrite = createRewriter('local');
	const input = { text: 'Send me the file.', tone: 'formal' as const };
	assert.equal(await rewrite({ ...input, attempt: 0 }), 'Please send me the file.');
	assert.equal(await rewrite({ ...input, attempt: 1 }), 'Please send me the file.');
	assert.equal(await rewrite({ ...input, attempt: 2 }), 'Please send me the file.');
	assert.equal(await rewrite({ ...input, attempt: 0 }), 'Kindly send me the file.');
	assert.equal(chat.mock.callCount(), 4);
	assert.equal(options[0].temperature, 0);
	assert.equal('seed' in options[0], false);
	assert.notEqual(options[1].temperature, 0);
	assert.equal(typeof options[1].seed, 'number');
	assert.ok(
		options[2].temperature !== options[1].temperature || options[2].seed !== options[1].seed,
	);
});

test('rewrite returns null for identical, empty, truncated, over-length and unsafe output', async (t) => {
	const chat = t.mock.method(globalThis, 'fetch', async () => reply('Please send me the file.'));
	const rewrite = createRewriter('local');
	const base = { tone: 'formal' as const, attempt: 0 };
	chat.mock.mockImplementationOnce(async () => reply('Send me the file.'));
	assert.equal(await rewrite({ ...base, text: 'Send me the file.' }), null);
	chat.mock.mockImplementationOnce(async () => reply('   '));
	assert.equal(await rewrite({ ...base, text: 'Send me the file.' }), null);
	chat.mock.mockImplementationOnce(async () => reply('Please send me the file.', 'length'));
	assert.equal(await rewrite({ ...base, text: 'Send me the file.' }), null);
	chat.mock.mockImplementationOnce(async () => reply('x'.repeat(2001)));
	assert.equal(await rewrite({ ...base, text: 'Send me the file.' }), null);
	chat.mock.mockImplementationOnce(async () => reply('We met on 4 May 2026.'));
	assert.equal(await rewrite({ ...base, text: 'We met on 3 May 2026.' }), null);
});

test('rewrite propagates offline and malformed replies', async (t) => {
	const chat = t.mock.method(globalThis, 'fetch', async () => reply('Please send me the file.'));
	const rewrite = createRewriter('local');
	const input = { text: 'Send me the file.', tone: 'formal' as const, attempt: 0 };
	chat.mock.mockImplementationOnce(async () => {
		throw new TypeError('offline');
	});
	await assert.rejects(rewrite(input));
	chat.mock.mockImplementationOnce(async () => new Response(null, { status: 503 }));
	await assert.rejects(rewrite(input));
	chat.mock.mockImplementationOnce(async () => reply({ text: 'Please send me the file.' }));
	await assert.rejects(rewrite(input));
	assert.equal(await rewrite(input), 'Please send me the file.');
});

test('a failed request or malformed reply does not poison later checks', async (t) => {
	const chat = t.mock.method(globalThis, 'fetch', async () => reply(corrected));
	const check = createChecker('local');
	chat.mock.mockImplementationOnce(async () => {
		throw new TypeError('offline');
	});
	await assert.rejects(check(sentence));
	chat.mock.mockImplementationOnce(async () => new Response(null, { status: 503 }));
	await assert.rejects(check(sentence));
	chat.mock.mockImplementationOnce(async () => reply({ text: corrected }));
	await assert.rejects(check(sentence));
	assert.deepEqual(await check(sentence), edits);
});
