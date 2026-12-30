import assert from 'node:assert/strict';
import { EventEmitter, once } from 'node:events';
import { createServer, type RequestListener, request } from 'node:http';
import { type TestContext, test } from 'node:test';
import { setImmediate } from 'node:timers/promises';
import { createGeorgeServer, type GeorgeServerOptions } from '../src/server.ts';
import type { Check, Sentence } from '../src/types.ts';

const extensionId = 'abcdefghijklmnopabcdefghijklmnop';
const origin = `chrome-extension://${extensionId}`;
const headers = { origin, 'content-type': 'application/json; charset=utf-8' };
const sentence = { id: 'a', text: 'I saw there cat.' };

async function start(t: TestContext, check: Check, options?: GeorgeServerOptions) {
	const server = createGeorgeServer(extensionId, { checkForModel: () => check, ...options });
	await once(server.listen(0, '127.0.0.1'), 'listening');
	t.after(() => server[Symbol.asyncDispose]());
	const address = server.address();
	assert.ok(address && typeof address !== 'string');
	return `http://127.0.0.1:${address.port}`;
}

async function startTags(t: TestContext, handler: RequestListener) {
	const server = createServer(handler);
	await once(server.listen(0, '127.0.0.1'), 'listening');
	t.after(async () => {
		server.closeAllConnections();
		await server[Symbol.asyncDispose]();
	});
	const address = server.address();
	assert.ok(address && typeof address !== 'string');
	return address.port;
}

function tagsHandler(models: string[], hits: { count: number }): RequestListener {
	return (_req, res) => {
		hits.count++;
		res
			.writeHead(200, { 'Content-Type': 'application/json' })
			.end(JSON.stringify({ models: models.map((name) => ({ name })) }));
	};
}

function postStatus(base: string, body: unknown) {
	return fetch(`${base}/v1/status`, {
		method: 'POST',
		headers,
		body: JSON.stringify(body),
	});
}

function post(base: string, sentences: unknown) {
	return fetch(`${base}/v1/check`, {
		method: 'POST',
		headers,
		body: JSON.stringify({ sentences }),
	});
}

function postRewrite(
	base: string,
	body: unknown,
	rewriteHeaders: Record<string, string> = headers,
) {
	return fetch(`${base}/v1/rewrite`, {
		method: 'POST',
		headers: rewriteHeaders,
		body: JSON.stringify(body),
	});
}

test('only the exact extension origin may check, preflight or query health', async (t) => {
	let calls = 0;
	const base = await start(t, async () => {
		calls++;
		return [];
	});
	for (const other of [
		undefined,
		'null',
		'https://example.org',
		`${origin}/`,
		`${origin}x`,
		`chrome-extension://${'a'.repeat(32)}`,
	]) {
		const denied: Record<string, string> = { 'content-type': 'application/json' };
		if (other) denied.origin = other;
		for (const response of [
			await fetch(`${base}/health`, { headers: denied }),
			await fetch(`${base}/v1/check`, {
				method: 'OPTIONS',
				headers: { ...denied, 'access-control-request-method': 'POST' },
			}),
			await fetch(`${base}/v1/check`, {
				method: 'POST',
				headers: denied,
				body: JSON.stringify({ sentences: [sentence] }),
			}),
		]) {
			assert.equal(response.status, 403);
			assert.equal(response.headers.get('access-control-allow-origin'), null);
		}
	}
	assert.equal(calls, 0);
	const health = await fetch(`${base}/health`, { headers: { origin } });
	assert.equal(health.status, 200);
	assert.equal(health.headers.get('access-control-allow-origin'), origin);
	assert.deepEqual(await health.json(), { ok: true });
});

test('preflight permits only the route method and JSON content header', async (t) => {
	const base = await start(t, async () => []);
	function preflight(path: string, method: string, requested = 'content-type') {
		return fetch(base + path, {
			method: 'OPTIONS',
			headers: {
				origin,
				'access-control-request-method': method,
				'access-control-request-headers': requested,
			},
		});
	}
	const response = await preflight('/v1/check', 'POST', 'Content-Type');
	assert.equal(response.status, 204);
	assert.equal(response.headers.get('access-control-allow-origin'), origin);
	assert.equal(response.headers.get('access-control-allow-methods'), 'POST');
	assert.equal(response.headers.get('access-control-allow-headers')?.toLowerCase(), 'content-type');
	assert.equal((await preflight('/health', 'GET')).status, 204);
	assert.equal((await preflight('/health', 'POST')).status, 403);
	assert.equal((await preflight('/v1/check', 'POST', 'content-type, authorization')).status, 403);
	assert.equal((await preflight('/missing', 'POST')).status, 404);
});

test('validates the full batch before processing any sentence', async (t) => {
	let calls = 0;
	const base = await start(t, async () => {
		calls++;
		return [];
	});
	const url = `${base}/v1/check`;
	assert.equal((await fetch(url, { method: 'POST', headers, body: '{' })).status, 400);
	assert.equal((await fetch(url, { method: 'POST', headers: { origin }, body: '{}' })).status, 415);
	for (const invalid of [
		null,
		{},
		{ id: 1, text: 'test' },
		{ id: 'b', text: 1 },
		{ ...sentence, before: null },
		{ ...sentence, text: '\u{1f680}'.repeat(801) },
		{ ...sentence, before: 'x'.repeat(1001) },
	]) {
		const response = await post(base, [sentence, invalid]);
		assert.equal(response.status, 400);
		assert.ok(!(await response.text()).includes(sentence.text));
	}
	assert.equal((await post(base, sentence)).status, 400);
	assert.equal((await post(base, Array(33).fill(sentence))).status, 400);
	assert.equal(calls, 0);
});

test('limits bytes even without Content-Length, not JS characters', async (t) => {
	let calls = 0;
	const base = await start(t, async () => {
		calls++;
		return [];
	});
	const sentences = Array.from({ length: 32 }, (_, i) => ({
		id: String(i),
		text: '界'.repeat(1600),
	}));
	assert.equal((await post(base, sentences)).status, 413);
	const req = request(`${base}/v1/check`, { method: 'POST', headers });
	const response = once(req, 'response');
	req.write(JSON.stringify({ sentences }));
	req.end();
	const [res] = await response;
	res.resume();
	assert.equal(res.statusCode, 413);
	assert.equal(calls, 0);
	const body = JSON.stringify({ sentences: [sentence] }).padEnd(128 * 1024);
	assert.equal((await fetch(`${base}/v1/check`, { method: 'POST', headers, body })).status, 200);
	assert.equal(calls, 1);
});

test('checks in order without overlapping work and returns only ids and edits', async (t) => {
	const seen: Sentence[] = [];
	let active = 0;
	let peak = 0;
	const edit = { start: 6, end: 11, replacement: 'their' };
	const base = await start(t, async (input) => {
		seen.push(input);
		peak = Math.max(peak, ++active);
		await setImmediate();
		active--;
		return input.id === 'a' ? [edit] : [];
	});
	const batch = [sentence, { id: 'b', text: 'x'.repeat(1600), before: 'a'.repeat(1000) }];
	const response = await post(base, batch);
	assert.equal(response.status, 200);
	assert.equal(response.headers.get('access-control-allow-origin'), origin);
	assert.deepEqual(await response.json(), {
		results: [
			{ id: 'a', edits: [edit] },
			{ id: 'b', edits: [] },
		],
	});
	assert.deepEqual(seen, batch);
	assert.equal(peak, 1);
});

test('backend failures return 503 without text or partial results and do not stall later checks', async (t) => {
	const base = await start(t, async ({ id, text }) => {
		if (id === 'b') throw new Error(text);
		return [];
	});
	const failed = await post(base, [sentence, { ...sentence, id: 'b' }]);
	assert.equal(failed.status, 503);
	assert.equal(await failed.text(), '');
	assert.deepEqual(await (await post(base, [sentence])).json(), {
		results: [{ id: 'a', edits: [] }],
	});
});

test('selects the configured model and isolates its checker from overrides', async (t) => {
	const created: string[] = [];
	const base = await start(t, async () => [], {
		defaultModel: 'qwen3.5:4b',
		checkForModel(model) {
			created.push(model);
			return async () => [{ start: 0, end: 0, replacement: model }];
		},
	});
	for (const model of [
		undefined,
		'qwen3.5:2b',
		'qwen3.5:4b',
		'qwen3.5:4b-q8_0',
		'gemma4:e2b-it-qat',
		'qwen3.5:2b',
		undefined,
	]) {
		const response = await fetch(`${base}/v1/check`, {
			method: 'POST',
			headers,
			body: JSON.stringify({ sentences: [sentence], model }),
		});
		assert.deepEqual(await response.json(), {
			results: [{ id: 'a', edits: [{ start: 0, end: 0, replacement: model ?? 'qwen3.5:4b' }] }],
		});
	}
	assert.deepEqual(created, ['qwen3.5:4b', 'qwen3.5:2b', 'qwen3.5:4b-q8_0', 'gemma4:e2b-it-qat']);
});

test('invalid model overrides are rejected before checking or querying Ollama', async (t) => {
	let calls = 0;
	const created: string[] = [];
	const hits = { count: 0 };
	const tags = await startTags(t, tagsHandler(['qwen3.5:2b'], hits));
	const base = await start(
		t,
		async () => {
			calls++;
			return [];
		},
		{
			checkForModel: (model) => {
				created.push(model);
				return async () => [];
			},
			ollamaPort: tags,
		},
	);
	const invalid: unknown[] = [
		null,
		123,
		'',
		'qwen3.5:2b:latest',
		'QWEN3.5:2B',
		'qwen3.5:2B',
		'llama3:latest',
		'qwen3.5:2b ',
		' qwen3.5:2b',
		'qwen3.5:4b-q8_0:latest',
		'qwen3.5:4b-q8',
		'QWEN3.5:4B-Q8_0',
		'qwen3.5:4b-q8_0 ',
		'gemma4:e2b-it-qat:latest',
		'gemma4:e2b',
		'gemma4:e2b-it',
		'Gemma4:e2b-it-qat',
		'gemma4:e2b-it-qat ',
		'gpt-oss:20b',
		['qwen3.5:2b'],
		{ name: 'qwen3.5:2b' },
	];
	for (const model of invalid) {
		const checked = await fetch(`${base}/v1/check`, {
			method: 'POST',
			headers,
			body: JSON.stringify({ sentences: [sentence], model }),
		});
		assert.equal(checked.status, 400);
		assert.equal((await postStatus(base, { model })).status, 400);
	}
	assert.equal(calls, 0);
	assert.deepEqual(created, []);
	assert.equal(hits.count, 0);
	assert.equal((await postStatus(base, { model: 'qwen3.5:2b' })).status, 200);
	assert.equal(hits.count, 1);
});

test('status reports the exact installed model including untagged latest', async (t) => {
	const hits = { count: 0 };
	const tags = await startTags(
		t,
		tagsHandler(
			[
				'localmodel:latest',
				'qwen3.5:2b',
				'qwen3.5:4b-extra',
				'qwen3.5:4b-q8_0',
				'gemma4:e2b-it-qat',
			],
			hits,
		),
	);
	const base = await start(t, async () => [], {
		defaultModel: 'localmodel',
		ollamaPort: tags,
	});
	const fallback = await postStatus(base, {});
	assert.equal(fallback.status, 200);
	assert.equal(fallback.headers.get('access-control-allow-origin'), origin);
	assert.deepEqual(await fallback.json(), {
		ollama: true,
		model: 'localmodel',
		available: true,
	});
	assert.deepEqual(await (await postStatus(base, { model: 'qwen3.5:2b' })).json(), {
		ollama: true,
		model: 'qwen3.5:2b',
		available: true,
	});
	assert.deepEqual(await (await postStatus(base, { model: 'qwen3.5:4b' })).json(), {
		ollama: true,
		model: 'qwen3.5:4b',
		available: false,
	});
	assert.deepEqual(await (await postStatus(base, { model: 'qwen3.5:4b-q8_0' })).json(), {
		ollama: true,
		model: 'qwen3.5:4b-q8_0',
		available: true,
	});
	assert.deepEqual(await (await postStatus(base, { model: 'gemma4:e2b-it-qat' })).json(), {
		ollama: true,
		model: 'gemma4:e2b-it-qat',
		available: true,
	});
	assert.equal(hits.count, 5);
});

test('status reports unavailable when Ollama errors, redirects, hangs or returns invalid JSON', async (t) => {
	const handlers: RequestListener[] = [
		(_req, res) => res.writeHead(500).end(),
		(_req, res) => res.writeHead(302, { Location: '/redirect' }).end(),
		() => undefined,
		(_req, res) => res.writeHead(200).end('not json'),
	];
	for (const handler of handlers) {
		const base = await start(t, async () => [], {
			ollamaPort: await startTags(t, handler),
			ollamaTimeoutMs: 100,
		});
		const response = await postStatus(base, { model: 'qwen3.5:2b' });
		assert.equal(response.status, 200);
		assert.deepEqual(await response.json(), {
			ollama: false,
			model: 'qwen3.5:2b',
			available: false,
		});
	}
});

test('status requires the exact origin, POST and a JSON object', async (t) => {
	const hits = { count: 0 };
	const tags = await startTags(t, tagsHandler(['qwen3.5:2b'], hits));
	const base = await start(t, async () => [], { ollamaPort: tags });
	const url = `${base}/v1/status`;
	const denied = await fetch(url, {
		method: 'POST',
		headers: { origin: 'https://example.org', 'content-type': 'application/json' },
		body: '{}',
	});
	assert.equal(denied.status, 403);
	assert.equal(denied.headers.get('access-control-allow-origin'), null);
	assert.equal((await fetch(url, { headers: { origin } })).status, 405);
	assert.equal((await fetch(url, { method: 'POST', headers: { origin }, body: '{}' })).status, 415);
	for (const body of ['', '{', '[]', 'null', '"qwen3.5:2b"']) {
		assert.equal((await fetch(url, { method: 'POST', headers, body })).status, 400);
	}
	const preflight = await fetch(url, {
		method: 'OPTIONS',
		headers: {
			origin,
			'access-control-request-method': 'POST',
			'access-control-request-headers': 'content-type',
		},
	});
	assert.equal(preflight.status, 204);
	assert.equal(preflight.headers.get('access-control-allow-methods'), 'POST');
	assert.equal(hits.count, 0);
	assert.deepEqual(await (await postStatus(base, {})).json(), {
		ollama: true,
		model: 'qwen3.5:2b',
		available: true,
	});
	assert.equal(hits.count, 1);
});

test('rewrite requires the exact origin, POST preflight and JSON content type', async (t) => {
	let calls = 0;
	const base = await start(t, async () => [], {
		rewriteForModel: () => async () => {
			calls++;
			return 'Please send me the file.';
		},
	});
	const body = { text: 'Send me the file.', tone: 'formal' };
	for (const other of [undefined, 'null', 'https://example.org', `${origin}/`, `${origin}x`]) {
		const denied: Record<string, string> = { 'content-type': 'application/json' };
		if (other) denied.origin = other;
		const response = await postRewrite(base, body, denied);
		assert.equal(response.status, 403);
		assert.equal(response.headers.get('access-control-allow-origin'), null);
		const preflight = await fetch(`${base}/v1/rewrite`, {
			method: 'OPTIONS',
			headers: { ...denied, 'access-control-request-method': 'POST' },
		});
		assert.equal(preflight.status, 403);
	}
	assert.equal(calls, 0);
	const preflight = await fetch(`${base}/v1/rewrite`, {
		method: 'OPTIONS',
		headers: {
			origin,
			'access-control-request-method': 'POST',
			'access-control-request-headers': 'Content-Type',
		},
	});
	assert.equal(preflight.status, 204);
	assert.equal(preflight.headers.get('access-control-allow-methods'), 'POST');
	assert.equal((await fetch(`${base}/v1/rewrite`, { headers: { origin } })).status, 405);
	assert.equal(
		(
			await fetch(`${base}/v1/rewrite`, {
				method: 'POST',
				headers: { origin },
				body: JSON.stringify(body),
			})
		).status,
		415,
	);
	const ok = await postRewrite(base, body);
	assert.equal(ok.status, 200);
	assert.equal(ok.headers.get('access-control-allow-origin'), origin);
	assert.equal(ok.headers.get('cache-control'), 'no-store');
	assert.deepEqual(await ok.json(), { rewrite: 'Please send me the file.' });
	assert.equal(calls, 1);
});

test('rewrite validates text, tone, attempt and model before rewriting', async (t) => {
	const seen: unknown[] = [];
	const base = await start(t, async () => [], {
		rewriteForModel: () => async (input) => {
			seen.push(input);
			return 'Done.';
		},
	});
	assert.equal(
		(await fetch(`${base}/v1/rewrite`, { method: 'POST', headers, body: '{' })).status,
		400,
	);
	assert.equal(
		(await fetch(`${base}/v1/rewrite`, { method: 'POST', headers, body: '[]' })).status,
		400,
	);
	const valid = { text: 'Send me the file.', tone: 'formal' };
	const oversized = JSON.stringify(valid).padEnd(128 * 1024 + 1);
	assert.equal(
		(await fetch(`${base}/v1/rewrite`, { method: 'POST', headers, body: oversized })).status,
		413,
	);
	for (const body of [
		{},
		{ tone: 'formal' },
		{ text: 'Send me the file.' },
		{ ...valid, text: '' },
		{ ...valid, text: '   ' },
		{ ...valid, text: ' Send me the file.' },
		{ ...valid, text: 'Send me the file. ' },
		{ ...valid, text: 5 },
		{ ...valid, text: null },
		{ ...valid, text: '\u{1f600}'.repeat(801) },
		{ ...valid, tone: 'casual' },
		{ ...valid, tone: 'Formal' },
		{ ...valid, tone: '' },
		{ ...valid, tone: null },
		{ ...valid, tone: 5 },
		{ ...valid, tone: ['formal'] },
		{ ...valid, attempt: -1 },
		{ ...valid, attempt: 101 },
		{ ...valid, attempt: 0.5 },
		{ ...valid, attempt: '1' },
		{ ...valid, attempt: null },
		{ ...valid, attempt: true },
		{ ...valid, attempt: [1] },
		{ ...valid, model: 'llama3:latest' },
		{ ...valid, model: 'qwen3.5:2b ' },
		{ ...valid, model: 'qwen3.5:4b-q8_0 ' },
		{ ...valid, model: 'gemma4:e2b-it-qat:latest' },
		{ ...valid, model: 'gemma4:e2b' },
		{ ...valid, model: 123 },
		{ ...valid, model: null },
	]) {
		const response = await postRewrite(base, body);
		assert.equal(response.status, 400, JSON.stringify(body));
		assert.ok(!(await response.text()).includes('Send me the file'));
	}
	assert.deepEqual(seen, []);
	for (const tone of ['formal', 'friendlier', 'shorter', 'clearer'] as const) {
		assert.equal((await postRewrite(base, { text: 'Send me the file.', tone })).status, 200);
	}
	assert.equal(
		(await postRewrite(base, { text: '\u{1f600}'.repeat(800), tone: 'shorter', attempt: 100 }))
			.status,
		200,
	);
	assert.deepEqual(seen, [
		{ text: 'Send me the file.', tone: 'formal', attempt: 0 },
		{ text: 'Send me the file.', tone: 'friendlier', attempt: 0 },
		{ text: 'Send me the file.', tone: 'shorter', attempt: 0 },
		{ text: 'Send me the file.', tone: 'clearer', attempt: 0 },
		{ text: '\u{1f600}'.repeat(800), tone: 'shorter', attempt: 100 },
	]);
});

test('rewrite returns null without a rewrite and isolates rewriters by model', async (t) => {
	const created: string[] = [];
	const base = await start(t, async () => [], {
		rewriteForModel(model) {
			created.push(model);
			return async ({ tone }) => (tone === 'shorter' ? null : `Rewritten with ${model}.`);
		},
	});
	assert.deepEqual(await (await postRewrite(base, { text: 'Send it.', tone: 'formal' })).json(), {
		rewrite: 'Rewritten with qwen3.5:2b.',
	});
	assert.deepEqual(
		await (
			await postRewrite(base, { text: 'Send it.', tone: 'formal', model: 'qwen3.5:4b' })
		).json(),
		{ rewrite: 'Rewritten with qwen3.5:4b.' },
	);
	assert.deepEqual(
		await (
			await postRewrite(base, {
				text: 'Send it.',
				tone: 'formal',
				model: 'qwen3.5:4b-q8_0',
			})
		).json(),
		{ rewrite: 'Rewritten with qwen3.5:4b-q8_0.' },
	);
	assert.deepEqual(
		await (
			await postRewrite(base, {
				text: 'Send it.',
				tone: 'formal',
				model: 'gemma4:e2b-it-qat',
			})
		).json(),
		{ rewrite: 'Rewritten with gemma4:e2b-it-qat.' },
	);
	assert.deepEqual(await (await postRewrite(base, { text: 'Send it.', tone: 'shorter' })).json(), {
		rewrite: null,
	});
	assert.deepEqual(created, ['qwen3.5:2b', 'qwen3.5:4b', 'qwen3.5:4b-q8_0', 'gemma4:e2b-it-qat']);
});

test('rewrite backend failures return 503 without text and do not stall later rewrites', async (t) => {
	let calls = 0;
	const base = await start(t, async () => [], {
		rewriteForModel:
			() =>
			async ({ text }) => {
				calls++;
				if (calls === 1) throw new Error(text);
				return 'Please send me the file.';
			},
	});
	const failed = await postRewrite(base, { text: 'Send me the file.', tone: 'formal' });
	assert.equal(failed.status, 503);
	assert.equal(await failed.text(), '');
	assert.deepEqual(
		await (await postRewrite(base, { text: 'Send me the file.', tone: 'formal' })).json(),
		{
			rewrite: 'Please send me the file.',
		},
	);
	assert.equal(calls, 2);
});

test('rewrite shares the serial queue with checks', async (t) => {
	let active = 0;
	let peak = 0;
	const checkGate = new EventEmitter();
	const checkEntered = new EventEmitter();
	const order: string[] = [];
	const base = await start(
		t,
		async () => {
			order.push('check:start');
			peak = Math.max(peak, ++active);
			checkEntered.emit('entered');
			await once(checkGate, 'release');
			active--;
			order.push('check:end');
			return [];
		},
		{
			rewriteForModel: () => async () => {
				peak = Math.max(peak, ++active);
				order.push('rewrite');
				active--;
				return 'Please send me the file.';
			},
		},
	);
	const checking = post(base, [sentence]);
	await once(checkEntered, 'entered');
	const rewriting = postRewrite(base, { text: 'Send me the file.', tone: 'formal' });
	await setImmediate();
	await setImmediate();
	assert.deepEqual(order, ['check:start']);
	checkGate.emit('release');
	assert.deepEqual(await (await checking).json(), { results: [{ id: 'a', edits: [] }] });
	assert.deepEqual(await (await rewriting).json(), { rewrite: 'Please send me the file.' });
	assert.deepEqual(order, ['check:start', 'check:end', 'rewrite']);
	assert.equal(peak, 1);
});
