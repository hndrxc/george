import assert from 'node:assert/strict';
import { test } from 'node:test';
import { createRewriter, type RewriteOutcome, type RewriteTone } from '../src/rewrite.ts';
import { isSafeRewrite } from '../src/rewriteSafety.ts';

function reply(content: unknown, reason = 'stop') {
	return Response.json({
		message: { role: 'assistant', content },
		done: true,
		done_reason: reason,
	});
}

test('reports each completed rewrite outcome once', async (t) => {
	const cases: {
		text: string;
		content: string;
		tone?: RewriteTone;
		reason?: string;
		expected: RewriteOutcome;
		result: string | null;
	}[] = [
		{
			text: 'Send me the file.',
			content: 'Please send me the file.',
			expected: 'offered',
			result: 'Please send me the file.',
		},
		{
			text: 'Send me the file.',
			content: 'Send me the file.',
			expected: 'unchanged',
			result: null,
		},
		{
			text: 'Send me the file.',
			content: ' Please send me the file.',
			expected: 'whitespace',
			result: null,
		},
		{
			text: 'Send me the file today please.',
			content: 'Kindly send me the file today.',
			tone: 'shorter',
			expected: 'notShorter',
			result: null,
		},
		{
			text: 'Send me the file.',
			content: 'Please send me the file.',
			reason: 'length',
			expected: 'incomplete',
			result: null,
		},
		{
			text: 'We met on 3 May 2026.',
			content: 'We met on 4 May 2026.',
			expected: 'protected',
			result: null,
		},
		{
			text: 'Send it today.',
			content: "Here's a clearer version: Send it today.",
			expected: 'wrapper',
			result: null,
		},
		{
			text: 'The meeting is in January.',
			content: 'The meeting is in February.',
			expected: 'dates',
			result: null,
		},
		{
			text: 'Send it to Ana.',
			content: 'Send it to Anna.',
			expected: 'names',
			result: null,
		},
		{
			text: 'Send three copies.',
			content: 'Send four copies.',
			expected: 'quantities',
			result: null,
		},
	];
	const outcomes: RewriteOutcome[] = [];
	const chat = t.mock.method(globalThis, 'fetch', async () => reply('Please send me the file.'));
	const rewrite = createRewriter('local', (outcome) => outcomes.push(outcome));
	for (const { text, content, tone = 'formal', reason, expected, result } of cases) {
		chat.mock.mockImplementationOnce(async () => reply(content, reason));
		outcomes.length = 0;
		assert.equal(await rewrite({ text, tone, attempt: 0 }), result, expected);
		assert.deepEqual(outcomes, [expected]);
	}
	assert.equal(chat.mock.callCount(), cases.length);
});

test('recognizes a sentence-opening verb rather than a dropped name', async (t) => {
	const outcomes: RewriteOutcome[] = [];
	t.mock.method(globalThis, 'fetch', async () => reply("Sorry, I'm running late today."));
	const rewrite = createRewriter('local', (outcome) => outcomes.push(outcome));
	assert.equal(
		await rewrite({ text: 'Running late today.', tone: 'formal', attempt: 0 }),
		"Sorry, I'm running late today.",
	);
	assert.deepEqual(outcomes, ['offered']);
	assert.equal(isSafeRewrite('Running late today.', "Sorry, I'm running late today."), true);
});

test('offers just the decoded suggestion and reports its outcome once', async (t) => {
	const text = 'Send Ana the file by Friday.';
	const outcomes: RewriteOutcome[] = [];
	const chat = t.mock.method(globalThis, 'fetch', async () => reply(''));
	const rewrite = createRewriter('local', (outcome) => outcomes.push(outcome));
	const proposed = 'Could you please send Ana the file by Friday?';
	for (const content of [
		JSON.stringify(proposed),
		JSON.stringify({ TEXT: proposed }),
		`“${proposed}”`,
	]) {
		chat.mock.mockImplementationOnce(async () => reply(content));
		assert.equal(await rewrite({ text, tone: 'friendlier', attempt: 0 }), proposed);
	}
	assert.deepEqual(outcomes, ['offered', 'offered', 'offered']);
});

test('wrapping a reply cannot bypass a rejection', async (t) => {
	const outcomes: RewriteOutcome[] = [];
	const chat = t.mock.method(globalThis, 'fetch', async () => reply(''));
	const rewrite = createRewriter('local', (outcome) => outcomes.push(outcome));
	const text = 'We cannot send Ana $500 before Friday.';
	const cases: [string, RewriteOutcome, RewriteTone?][] = [
		[text, 'unchanged'],
		['We cannot send Ana $500 before Friday. ', 'whitespace'],
		['We cannot send Ana the full $500 before Friday.', 'notShorter', 'shorter'],
		['We cannot send Ben $500 before Friday.', 'names'],
		['We cannot send Ana $500 before Tuesday.', 'dates'],
		['We cannot send Ana $600 before Friday.', 'protected'],
		['We can send Ana $500 before Friday.', 'meaning'],
		['We cannot send Ana $500 by Friday.', 'meaning'],
		['Here is a rewrite: We cannot send Ana $500 before Friday.', 'wrapper'],
	];
	for (const [value, expected, tone = 'formal'] of cases) {
		for (const content of [JSON.stringify(value), JSON.stringify({ TEXT: value })]) {
			chat.mock.mockImplementationOnce(async () => reply(content));
			outcomes.length = 0;
			assert.equal(await rewrite({ text, tone, attempt: 1 }), null);
			assert.deepEqual(outcomes, [expected]);
		}
	}
});

test('reports protected before wrapper when both safety gates fail', async (t) => {
	const outcomes: RewriteOutcome[] = [];
	t.mock.method(globalThis, 'fetch', async () => reply("Here's a clearer version: Send $6 today."));
	const rewrite = createRewriter('local', (outcome) => outcomes.push(outcome));
	assert.equal(await rewrite({ text: 'Send $5 today.', tone: 'formal', attempt: 0 }), null);
	assert.deepEqual(outcomes, ['protected']);
});

test('does not report an outcome when the chat request throws', async (t) => {
	const outcomes: RewriteOutcome[] = [];
	const chat = t.mock.method(globalThis, 'fetch', async () => reply('Please send me the file.'));
	const rewrite = createRewriter('local', (outcome) => outcomes.push(outcome));
	const input = { text: 'Send me the file.', tone: 'formal' as const, attempt: 0 };
	chat.mock.mockImplementationOnce(async () => {
		throw new TypeError('offline');
	});
	await assert.rejects(rewrite(input));
	chat.mock.mockImplementationOnce(async () => new Response(null, { status: 503 }));
	await assert.rejects(rewrite(input));
	assert.deepEqual(outcomes, []);
	assert.equal(await rewrite(input), 'Please send me the file.');
	assert.deepEqual(outcomes, ['offered']);
});

test('rewrites without an outcome observer', async (t) => {
	t.mock.method(globalThis, 'fetch', async () => reply('Please send me the file.'));
	const rewrite = createRewriter('local');
	assert.equal(
		await rewrite({ text: 'Send me the file.', tone: 'formal', attempt: 0 }),
		'Please send me the file.',
	);
});
