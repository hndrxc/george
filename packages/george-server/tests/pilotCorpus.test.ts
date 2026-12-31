import assert from 'node:assert/strict';
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { test } from 'node:test';
import { runCorpus } from '../pilot/corpus.ts';
import { billing, capNano, createLedger, models } from '../pilot/ledger.ts';
import { identify } from '../pilot/pipeline.ts';
import { requestBatch, reserveNano, teachers } from '../pilot/teacher.ts';

test('the $2 ceiling covers both judges, generation, and unresolved reservations after reopening', async (t) => {
	const db = new DatabaseSync(':memory:');
	t.after(() => db.close());
	createLedger(db);
	const budget = billing(db);
	const batch = { task: 'clean' as const, count: 1 };
	const glm = budget.account('glm');
	const qwen = budget.account('qwen4');
	const request = glm.reserve(batch);
	qwen.reserve(batch);
	glm.settle(request, { input: 100, output: 20, costNano: 25000 });
	let exposure = 25000 + reserveNano(models.qwen4);
	const cost = reserveNano(models.teacher);
	const teacher = budget.account('teacher');
	while (exposure + 2 * cost <= capNano) {
		teacher.reserve(batch);
		exposure += cost;
	}
	const reopened = billing(db);
	const provider = t.mock.method(
		globalThis,
		'fetch',
		async () => new Response(null, { status: 401 }),
	);
	const run = () => requestBatch(batch, reopened.account('teacher'), models.teacher, 'dummy');
	const results = await Promise.allSettled([run(), run()]);
	assert.equal(provider.mock.callCount(), 1);
	assert.deepEqual(
		results.map((r) => r.status === 'rejected' && r.reason.message),
		['DeepInfra returned HTTP 401.', 'Corpus spending limit reached.'],
	);
	assert.equal(db.prepare('SELECT sum(cost) AS cost FROM attempts').get()?.cost, exposure + cost);
	assert(exposure + cost <= 2_000_000_000 && exposure + 2 * cost > 2_000_000_000);
	assert.throws(() => billing(db).account('glm').reserve(batch), /spending limit/);
	db.exec('UPDATE attempts SET cost = 0 WHERE id = 2');
	assert.throws(() => billing(db), /reservation/);
});

test('pilot imports are deduplicated, reviewed only once per judge and never exported after a partial review', async (t) => {
	const root = mkdtempSync(join(tmpdir(), 'george-corpus-'));
	t.after(() => rmSync(root, { recursive: true, force: true }));
	const dir = join(root, 'corpus');
	mkdirSync(join(root, 'deepseek-low'));
	const input = 'The amber sailboat drifted past the lighthouse at dusk.';
	const row = identify('clean', { input, output: input });
	for (const name of ['qwen', 'deepseek-low'] as const) {
		const { model, reasoning } = teachers[name];
		writeFileSync(
			join(root, name === 'qwen' ? '' : name, 'state.json'),
			JSON.stringify({ teacher: model, reasoning, rows: [row], reviews: { [row.id]: 'approve' } }),
		);
	}
	let fail = true;
	const sent: string[] = [];
	t.mock.method(globalThis, 'fetch', async (...[, init]: Parameters<typeof fetch>) => {
		const { model } = JSON.parse(String(init?.body));
		sent.push(model);
		if ((model === models.qwen4.model && fail) || model === models.teacher.model)
			return new Response(null, { status: 401 });
		const checks = [
			{
				pair: 1,
				input: 'correct',
				output: 'correct',
				meaning: 'same',
				change: 'clear',
				note: 'Natural statement.',
			},
		];
		return Response.json({
			model,
			usage: { prompt_tokens: 100, completion_tokens: 40 },
			choices: [{ finish_reason: 'stop', message: { content: JSON.stringify({ checks }) } }],
		});
	});
	await assert.rejects(runCorpus(root, 'build', 'dummy'), /Missing corpus ledger/);
	const before = await runCorpus(root, 'init');
	assert.equal(before.rejected.duplicate, 1);
	assert.equal(before.verdicts.pending, 1);
	assert.equal(
		Object.values(before.remaining).reduce((a, b) => a + b, 0),
		4999,
	);
	await assert.rejects(runCorpus(root, 'init'), { code: 'EEXIST' });
	await assert.rejects(runCorpus(root, 'build'), /DEEPINFRA_API_KEY/);
	assert.deepEqual(sent, []);
	await assert.rejects(runCorpus(root, 'build', 'dummy'), /401/);
	assert.deepEqual(sent, [models.glm.model, models.qwen4.model]);
	const partial = await runCorpus(root, 'status');
	assert.equal(partial.unconfirmed, 1);
	const approved = () => readFileSync(join(dir, 'approved.jsonl'), 'utf8');
	assert.equal(approved(), '');
	fail = false;
	await assert.rejects(runCorpus(root, 'build', 'dummy'), /401/);
	assert.equal(sent.filter((m) => m === models.glm.model).length, 1);
	assert.equal(sent.filter((m) => m === models.qwen4.model).length, 2);
	assert.deepEqual(JSON.parse(approved()), row);
	writeFileSync(
		join(dir, 'exclusions.json'),
		JSON.stringify({ [row.id]: 'Bad label', unknown: 'Unrecognized ID' }),
	);
	await assert.rejects(runCorpus(root, 'exclude'), /approved ID/);
	assert.equal((await runCorpus(root, 'status')).approved, 1);
	writeFileSync(join(dir, 'exclusions.json'), JSON.stringify({ [row.id]: 'Bad label' }));
	const final = await runCorpus(root, 'exclude');
	assert.equal(final.approved, 0);
	assert.equal(final.verdicts.excluded, 1);
	assert.equal(approved(), '');
	rmSync(join(dir, 'ledger.sqlite'));
	await assert.rejects(runCorpus(root, 'build', 'dummy'), /Missing corpus ledger/);
	await assert.rejects(runCorpus(root, 'init'), { code: 'EEXIST' });
});
