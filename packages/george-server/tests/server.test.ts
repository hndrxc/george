import assert from 'node:assert/strict';
import { once } from 'node:events';
import { request } from 'node:http';
import { type TestContext, test } from 'node:test';
import { setImmediate } from 'node:timers/promises';
import { createGeorgeServer } from '../src/server.ts';
import type { Check, Sentence } from '../src/types.ts';

const extensionId = 'abcdefghijklmnopabcdefghijklmnop';
const origin = `chrome-extension://${extensionId}`;
const headers = { origin, 'content-type': 'application/json; charset=utf-8' };
const sentence = { id: 'a', text: 'I saw there cat.' };

async function start(t: TestContext, check: Check) {
	const server = createGeorgeServer(extensionId, check);
	await once(server.listen(0, '127.0.0.1'), 'listening');
	t.after(() => server[Symbol.asyncDispose]());
	const address = server.address();
	assert.ok(address && typeof address !== 'string');
	return `http://127.0.0.1:${address.port}`;
}

function post(base: string, sentences: unknown) {
	return fetch(`${base}/v1/check`, {
		method: 'POST',
		headers,
		body: JSON.stringify({ sentences }),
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
