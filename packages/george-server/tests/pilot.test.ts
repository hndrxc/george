import assert from 'node:assert/strict';
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { type TestContext, test } from 'node:test';
import { runPilot } from '../pilot/pipeline.ts';
import {
	type Attempt,
	budgetNano,
	exposure,
	requestBatch,
	reserveNano,
	teacher,
} from '../pilot/teacher.ts';

const batch = { task: 'clean' as const, count: 1 };
const input = 'The yellow sailboat drifted across the bay at sunset.';
const pair = { input, output: input };

function directory(t: TestContext) {
	const dir = mkdtempSync(join(tmpdir(), 'george-pilot-'));
	t.after(() => rmSync(dir, { recursive: true, force: true }));
	return dir;
}

function answer(estimated_cost?: number) {
	return Response.json({
		model: teacher,
		usage: { prompt_tokens: 100, completion_tokens: 20, estimated_cost },
		choices: [
			{ finish_reason: 'stop', message: { content: JSON.stringify({ examples: [pair] }) } },
		],
	});
}

test('each concurrent request reserves the maximum cost before dispatch; a retry cannot cross the last cent', async (t) => {
	const attempts: Attempt[] = Array.from(
		{ length: Math.floor(budgetNano / reserveNano) - 1 },
		() => ({ ...batch }),
	);
	let saved = 0;
	const save = () => {
		saved = exposure(attempts);
	};
	const provider = t.mock.method(globalThis, 'fetch', async () => {
		assert.equal(saved, Math.floor(budgetNano / reserveNano) * reserveNano);
		return new Response(null, { status: 429 });
	});
	const group = await Promise.allSettled([
		requestBatch(batch, attempts, save, 'dummy'),
		requestBatch(batch, attempts, save, 'dummy'),
	]);
	assert.equal(provider.mock.callCount(), 1);
	for (const outcome of group) {
		assert(outcome.status === 'rejected');
		assert.match(outcome.reason.message, /spending limit/);
	}
	assert(saved <= budgetNano && saved + reserveNano > budgetNano);
});

test('a billed reply is costed at the greater of the published and reported amounts', async (t) => {
	const attempts: Attempt[] = [];
	const provider = t.mock.method(globalThis, 'fetch', async () => answer(0.000035));
	assert.deepEqual(await requestBatch(batch, attempts, () => {}, 'dummy'), [pair]);
	provider.mock.mockImplementationOnce(async () => answer());
	await requestBatch(batch, attempts, () => {}, 'dummy');
	assert.equal(exposure(attempts), 35000 + 20000);
});

test('a crash or missing usage holds its full reservation and an unreadable balance blocks requests', async (t) => {
	const attempts: Attempt[] = [];
	const provider = t.mock.method(globalThis, 'fetch', async () =>
		Response.json({ model: teacher, choices: [] }),
	);
	await assert.rejects(
		requestBatch(batch, attempts, () => {}, 'dummy'),
		/usage/,
	);
	assert.equal(exposure(attempts), reserveNano);
	attempts[0].usage = { input: 1, output: 0, costNano: -1 };
	await assert.rejects(
		requestBatch(batch, attempts, () => {}, 'dummy'),
		/ledger/,
	);
	assert.equal(provider.mock.callCount(), 1);
});

test('a failed run resumes with its original exposure, no secrets or unreviewed exports', async (t) => {
	const dir = directory(t);
	const ledger = join(dir, 'state.json');
	const state = () => readFileSync(ledger, 'utf8');
	const secret = 'dummy-credential-must-not-persist';
	const provider = t.mock.method(
		globalThis,
		'fetch',
		async (...[url, init]: Parameters<typeof fetch>) => {
			assert.equal(url, 'https://api.deepinfra.com/v1/openai/chat/completions');
			assert.equal(init?.redirect, 'error');
			assert(!String(init?.body).includes(secret));
			assert(!String(init?.body).includes(input));
			assert(exposure(JSON.parse(state()).attempts) >= reserveNano);
			return new Response('private diagnostic', { status: 401 });
		},
	);
	await runPilot(dir, 'status');
	await assert.rejects(runPilot(dir, 'generate'), /DEEPINFRA_API_KEY/);
	assert.equal(provider.mock.callCount(), 0);
	await assert.rejects(runPilot(dir, 'generate', secret), /401/);
	assert.equal((await runPilot(dir, 'status')).exposureUSD, reserveNano / 1e9);
	provider.mock.mockImplementationOnce(async () => answer());
	await assert.rejects(runPilot(dir, 'generate', secret), /401/);
	assert(!state().includes(secret) && !state().includes('private diagnostic'));
	assert.equal(readFileSync(join(dir, 'approved.jsonl'), 'utf8'), '');
	const candidate = JSON.parse(readFileSync(join(dir, 'pending.jsonl'), 'utf8'));
	assert.equal(candidate.input, input);
	const calls = provider.mock.callCount();
	writeFileSync(join(dir, 'verdicts.json'), JSON.stringify({ [candidate.id]: 'approve' }));
	writeFileSync(join(dir, 'pending.jsonl'), 'changed');
	await assert.rejects(runPilot(dir, 'review'), /queue changed/);
	await runPilot(dir, 'status');
	const reviewed = await runPilot(dir, 'review');
	assert.equal(reviewed.pending, 0);
	assert.equal(reviewed.verdicts.approve, 1);
	assert.equal(JSON.parse(readFileSync(join(dir, 'approved.jsonl'), 'utf8')).id, candidate.id);
	assert.equal(provider.mock.callCount(), calls);
	assert.equal(reviewed.exposureUSD, ((calls - 1) * reserveNano + 20000) / 1e9);
	const original = JSON.parse(state());
	for (const rows of [[{ ...candidate, output: 'Different content' }], [candidate, candidate]]) {
		writeFileSync(ledger, JSON.stringify({ ...original, rows }));
		await assert.rejects(runPilot(dir, 'status'), /stale pilot row/);
	}
	writeFileSync(ledger, JSON.stringify({ ...original, attempts: [] }));
	await assert.rejects(runPilot(dir, 'status'), /stale pilot row/);
});

test('parallel processes cannot reset an active or missing pilot ledger', async (t) => {
	const dir = directory(t);
	const provider = t.mock.method(globalThis, 'fetch');
	writeFileSync(join(dir, 'lock'), '123');
	await assert.rejects(runPilot(dir, 'generate', 'dummy'), { code: 'EEXIST' });
	rmSync(join(dir, 'lock'));
	writeFileSync(join(dir, 'pending.jsonl'), 'existing');
	await assert.rejects(runPilot(dir, 'generate', 'dummy'), /Missing pilot ledger/);
	assert.equal(provider.mock.callCount(), 0);
});
