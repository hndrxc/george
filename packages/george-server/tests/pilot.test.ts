import assert from 'node:assert/strict';
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { type TestContext, test } from 'node:test';
import { runPilot } from '../pilot/pipeline.ts';
import {
	type Account,
	type Attempt,
	exposure,
	pilotAccount,
	requestBatch,
	reserveNano,
	teachers,
} from '../pilot/teacher.ts';

const batch = { task: 'clean' as const, count: 1 };
const input = 'The yellow sailboat drifted across the bay at sunset.';
const pair = { input, output: input };

function directory(t: TestContext) {
	const dir = mkdtempSync(join(tmpdir(), 'george-pilot-'));
	t.after(() => rmSync(dir, { recursive: true, force: true }));
	return dir;
}

function answer(estimated_cost?: number, model = teachers.qwen.model) {
	return Response.json({
		model,
		usage: { prompt_tokens: 100, completion_tokens: 20, estimated_cost },
		choices: [
			{ finish_reason: 'stop', message: { content: JSON.stringify({ examples: [pair] }) } },
		],
	});
}

for (const [name, teacher] of Object.entries(teachers)) {
	test(`each concurrent request reserves the maximum cost before dispatch; a retry cannot cross the last cent (${name})`, async (t) => {
		const reserve = reserveNano(teacher);
		const attempts: Attempt[] = Array.from(
			{ length: Math.floor(teacher.budgetNano / reserve) - 1 },
			() => ({ ...batch }),
		);
		let saved = 0;
		const save = () => {
			saved = exposure(attempts, teacher);
		};
		const provider = t.mock.method(globalThis, 'fetch', async () => {
			assert.equal(saved, Math.floor(teacher.budgetNano / reserve) * reserve);
			return new Response(null, { status: 429 });
		});
		const account = pilotAccount(teacher, attempts, save);
		const group = await Promise.allSettled([
			requestBatch(batch, account, teacher, 'dummy'),
			requestBatch(batch, account, teacher, 'dummy'),
		]);
		assert.equal(provider.mock.callCount(), 1);
		for (const outcome of group) {
			assert(outcome.status === 'rejected');
			assert.match(outcome.reason.message, /spending limit/);
		}
		assert(saved <= teacher.budgetNano && saved + reserve > teacher.budgetNano);
	});
}

test('a billed reply is costed at the greater of the published and reported amounts', async (t) => {
	const attempts: Attempt[] = [];
	const account = pilotAccount(teachers.qwen, attempts, () => {});
	const provider = t.mock.method(globalThis, 'fetch', async () => answer(0.000035));
	assert.deepEqual(await requestBatch(batch, account, teachers.qwen, 'dummy'), [pair]);
	provider.mock.mockImplementationOnce(async () => answer());
	await requestBatch(batch, account, teachers.qwen, 'dummy');
	assert.equal(exposure(attempts, teachers.qwen), 35000 + 20000);
});

test('a generic account is reserved before every fetch and settled once per attempt', async (t) => {
	const events: string[] = [];
	let nextId = 0;
	const account: Account = {
		reserve: (reserved) => {
			events.push(`reserve:${reserved.task}:${reserved.count}`);
			return ++nextId;
		},
		settle: (id, usage, error) => {
			events.push(`settle:${id}:${usage?.costNano ?? 'none'}:${error ?? 'ok'}`);
		},
	};
	let calls = 0;
	const provider = t.mock.method(globalThis, 'fetch', async () => {
		events.push('fetch');
		calls++;
		if (calls === 1) throw new Error('down');
		if (calls === 2)
			return Response.json({
				model: teachers.qwen.model,
				usage: { prompt_tokens: 100, completion_tokens: 20 },
				choices: [
					{
						finish_reason: 'stop',
						message: { content: JSON.stringify({ examples: [] }) },
					},
				],
			});
		return answer();
	});
	assert.deepEqual(await requestBatch(batch, account, teachers.qwen, 'dummy'), [pair]);
	assert.equal(provider.mock.callCount(), 3);
	assert.deepEqual(events, [
		'reserve:clean:1',
		'fetch',
		'settle:1:none:transport',
		'reserve:clean:1',
		'fetch',
		'settle:2:20000:incomplete batch',
		'reserve:clean:1',
		'fetch',
		'settle:3:20000:ok',
	]);
});

test('a crash or missing usage holds its full reservation and an unreadable balance blocks requests', async (t) => {
	const attempts: Attempt[] = [];
	const provider = t.mock.method(globalThis, 'fetch', async () =>
		Response.json({ model: teachers.qwen.model, choices: [] }),
	);
	const account = pilotAccount(teachers.qwen, attempts, () => {});
	await assert.rejects(requestBatch(batch, account, teachers.qwen, 'dummy'), /usage/);
	assert.equal(exposure(attempts, teachers.qwen), reserveNano(teachers.qwen));
	attempts[0].usage = { input: 1, output: 0, costNano: -1 };
	await assert.rejects(requestBatch(batch, account, teachers.qwen, 'dummy'), /ledger/);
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
			assert(exposure(JSON.parse(state()).attempts, teachers.qwen) >= reserveNano(teachers.qwen));
			return new Response('private diagnostic', { status: 401 });
		},
	);
	await runPilot(dir, 'status', teachers.qwen);
	await assert.rejects(runPilot(dir, 'generate', teachers.qwen), /DEEPINFRA_API_KEY/);
	assert.equal(provider.mock.callCount(), 0);
	await assert.rejects(runPilot(dir, 'generate', teachers.qwen, secret), /401/);
	assert.equal(
		(await runPilot(dir, 'status', teachers.qwen)).exposureUSD,
		reserveNano(teachers.qwen) / 1e9,
	);
	provider.mock.mockImplementationOnce(async () => answer());
	await assert.rejects(runPilot(dir, 'generate', teachers.qwen, secret), /401/);
	assert(!state().includes(secret) && !state().includes('private diagnostic'));
	assert.equal(readFileSync(join(dir, 'approved.jsonl'), 'utf8'), '');
	const candidate = JSON.parse(readFileSync(join(dir, 'pending.jsonl'), 'utf8'));
	assert.equal(candidate.input, input);
	const calls = provider.mock.callCount();
	writeFileSync(join(dir, 'verdicts.json'), JSON.stringify({ [candidate.id]: 'approve' }));
	writeFileSync(join(dir, 'pending.jsonl'), 'changed');
	await assert.rejects(runPilot(dir, 'review', teachers.qwen), /queue changed/);
	await runPilot(dir, 'status', teachers.qwen);
	const reviewed = await runPilot(dir, 'review', teachers.qwen);
	assert.equal(reviewed.pending, 0);
	assert.equal(reviewed.verdicts.approve, 1);
	assert.equal(JSON.parse(readFileSync(join(dir, 'approved.jsonl'), 'utf8')).id, candidate.id);
	assert.equal(provider.mock.callCount(), calls);
	assert.equal(reviewed.exposureUSD, ((calls - 1) * reserveNano(teachers.qwen) + 20000) / 1e9);
	const original = JSON.parse(state());
	for (const rows of [[{ ...candidate, output: 'Different content' }], [candidate, candidate]]) {
		writeFileSync(ledger, JSON.stringify({ ...original, rows }));
		await assert.rejects(runPilot(dir, 'status', teachers.qwen), /stale pilot row/);
	}
	writeFileSync(ledger, JSON.stringify({ ...original, attempts: [] }));
	await assert.rejects(runPilot(dir, 'status', teachers.qwen), /stale pilot row/);
});

test('parallel processes cannot reset an active or missing pilot ledger', async (t) => {
	const dir = directory(t);
	const provider = t.mock.method(globalThis, 'fetch');
	writeFileSync(join(dir, 'lock'), '123');
	await assert.rejects(runPilot(dir, 'generate', teachers.qwen, 'dummy'), { code: 'EEXIST' });
	rmSync(join(dir, 'lock'));
	writeFileSync(join(dir, 'pending.jsonl'), 'existing');
	await assert.rejects(runPilot(dir, 'generate', teachers.qwen, 'dummy'), /Missing pilot ledger/);
	assert.equal(provider.mock.callCount(), 0);
});

test('deepseek-low sends reasoning effort, qwen sends none, and a deepseek-none ledger is refused as deepseek-low', async (t) => {
	const dir = directory(t);
	const lowDir = directory(t);
	const bodies: string[] = [];
	let successes = 1;
	t.mock.method(globalThis, 'fetch', async (...[, init]: Parameters<typeof fetch>) => {
		const text = String(init?.body);
		bodies.push(text);
		if (successes-- > 0) {
			const { model } = JSON.parse(text) as { model: string };
			return answer(undefined, model);
		}
		return new Response('private diagnostic', { status: 401 });
	});
	await assert.rejects(runPilot(dir, 'generate', teachers['deepseek-none'], 'dummy'), /401/);
	await assert.rejects(runPilot(dir, 'status', teachers['deepseek-low']), /Invalid pilot ledger\./);
	successes = 1;
	await assert.rejects(runPilot(lowDir, 'generate', teachers['deepseek-low'], 'dummy'), /401/);
	successes = 1;
	assert.deepEqual(
		await requestBatch(
			batch,
			pilotAccount(teachers.qwen, [], () => {}),
			teachers.qwen,
			'dummy',
		),
		[pair],
	);
	const parsed = bodies.map((body) => JSON.parse(body) as Record<string, unknown>);
	const low = parsed.find((body) => body.reasoning_effort === 'low');
	assert(low);
	assert.equal(low.model, teachers['deepseek-low'].model);
	assert.equal(low.max_tokens, 8192);
	const qwenBody = parsed.find((body) => body.model === teachers.qwen.model);
	assert(qwenBody);
	assert(!('reasoning_effort' in qwenBody));
	assert.equal(qwenBody.max_tokens, teachers.qwen.maxOutput);
});
