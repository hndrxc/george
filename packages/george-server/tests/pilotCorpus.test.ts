import assert from 'node:assert/strict';
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { test } from 'node:test';
import { auditCorpus, runCorpus } from '../pilot/corpus.ts';
import { billing, capNano, createLedger, expandLedger, models } from '../pilot/ledger.ts';
import { identify } from '../pilot/pipeline.ts';
import { requestBatch, reserveNano, teachers } from '../pilot/teacher.ts';

function seedApproved(db: DatabaseSync, count: number, start = 0) {
	const insert = db.prepare(`INSERT INTO pairs(id, task, input, output, source, glm, qwen4, verdict)
		VALUES (?, 'clean', 'input', 'output', 'test', '{}', '{}', 'approve')`);
	db.exec('BEGIN');
	try {
		for (let i = 0; i < count; i++) insert.run(`pair-${start + i}`);
		db.exec('COMMIT');
	} catch (error) {
		db.exec('ROLLBACK');
		throw error;
	}
}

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

test('offline audit finds review risks without reclassifying approvals or counting pending rows', (t) => {
	const root = mkdtempSync(join(tmpdir(), 'george-corpus-audit-'));
	t.after(() => rmSync(root, { recursive: true, force: true }));
	const dir = join(root, 'corpus');
	mkdirSync(dir);
	const file = join(dir, 'ledger.sqlite');
	const db = new DatabaseSync(file);
	createLedger(db);
	const insert = db.prepare(`INSERT INTO pairs(id, task, input, output, source, glm, qwen4, verdict)
		VALUES (?, 'formal', ?, ?, 'teacher', '{}', '{}', ?)`);
	for (const id of ['approve', 'excluded', null]) {
		insert.run(String(id), 'Can you review the new invoice?', 'Review the new invoice.', id);
	}
	db.close();
	const before = readFileSync(file);
	const report = auditCorpus(root);
	assert.equal(report.approved, 1);
	assert.deepEqual(report.flags.lost_request, { count: 1, examples: ['approve'] });
	assert.equal(report.openings.overall.output.total, 1);
	assert.deepEqual(readFileSync(file), before);
});

test('expansion carries v1 exposure, including unresolved reservations, into a fresh $4 cap', (t) => {
	const db = new DatabaseSync(':memory:');
	t.after(() => db.close());
	createLedger(db);
	const before = billing(db);
	assert.deepEqual(
		[before.target, before.capNano, before.afterAttempt, before.previousExposureNano],
		[5000, capNano, 0, 0],
	);
	const batch = { task: 'clean' as const, count: 1 };
	const glm = before.account('glm');
	glm.settle(glm.reserve(batch), { input: 100, output: 20, costNano: 25000 });
	before.account('qwen4').reserve(batch);
	const teacher = before.account('teacher');
	teacher.settle(teacher.reserve(batch), { input: 100, output: 20, costNano: 25000 });
	const previousExposureNano = 50000 + reserveNano(models.qwen4);
	seedApproved(db, 5000);
	expandLedger(db);
	const expanded = billing(db);
	assert.deepEqual(
		[expanded.target, expanded.capNano, expanded.afterAttempt, expanded.previousExposureNano],
		[15000, 4_000_000_000, 3, previousExposureNano],
	);
	assert.equal(capNano, 2_000_000_000);
	assert.throws(() => expandLedger(db), /version/);
	assert.equal(db.prepare('SELECT count(*) AS n FROM attempts').get()?.n, 3);
	assert.equal(billing(db).previousExposureNano, previousExposureNano);
	assert.throws(
		() => expanded.account('qwen4').settle(2, { input: 100, output: 20, costNano: 25000 }),
		/reservation/,
	);
	const carried = db.prepare('SELECT cost, input FROM attempts WHERE id = 2').get();
	assert.equal(carried?.input, null);
	assert.equal(carried?.cost, reserveNano(models.qwen4));
	const rewrite = expanded.account('rewriter');
	rewrite.reserve({ task: 'shorter', count: 8 });
	assert.equal(
		billing(db).available('teacher'),
		Math.floor((4_000_000_000 - reserveNano(models.rewriter)) / reserveNano(models.teacher)),
	);
	while (expanded.available('teacher') > 0) expanded.account('teacher').reserve(batch);
	assert.equal(expanded.available('teacher'), 0);
	const current = Number(
		db.prepare('SELECT sum(cost) AS cost FROM attempts WHERE id > ?').get(expanded.afterAttempt)
			?.cost ?? 0,
	);
	assert(current <= 4_000_000_000 && current + reserveNano(models.teacher) > 4_000_000_000);
	assert(previousExposureNano + current > capNano);
	const reopened = billing(db);
	assert.equal(reopened.capNano, 4_000_000_000);
	assert.equal(reopened.available('teacher'), 0);
	assert.throws(() => reopened.account('teacher').reserve(batch), /spending limit/);
});

test('expansion refuses premature or pending ledgers without leaving v1', (t) => {
	const short = new DatabaseSync(':memory:');
	const pending = new DatabaseSync(':memory:');
	t.after(() => {
		short.close();
		pending.close();
	});
	createLedger(short);
	createLedger(pending);
	seedApproved(short, 4999);
	assert.throws(() => expandLedger(short), /5000 approved/);
	assert.deepEqual(
		[
			billing(short).target,
			billing(short).capNano,
			billing(short).afterAttempt,
			billing(short).previousExposureNano,
		],
		[5000, capNano, 0, 0],
	);
	assert.equal(Number(short.prepare('PRAGMA user_version').get()?.user_version ?? 0), 1);
	assert.equal(
		short
			.prepare("SELECT name FROM sqlite_master WHERE type = 'table' AND name = 'expansion'")
			.get(),
		undefined,
	);
	seedApproved(short, 1, 4999);
	expandLedger(short);
	assert.equal(billing(short).target, 15000);
	seedApproved(pending, 5000);
	pending
		.prepare(
			`INSERT INTO pairs(id, task, input, output, source) VALUES ('pair-pending', 'clean', 'input', 'output', 'test')`,
		)
		.run();
	assert.throws(() => expandLedger(pending), /no pending/);
	assert.equal(billing(pending).target, 5000);
	assert.equal(Number(pending.prepare('PRAGMA user_version').get()?.user_version ?? 0), 1);
});

test('v2 billing rejects inconsistent boundaries, tables, versions and changed historic costs', (t) => {
	const db = new DatabaseSync(':memory:');
	t.after(() => db.close());
	createLedger(db);
	const before = billing(db);
	const batch = { task: 'clean' as const, count: 1 };
	const glm = before.account('glm');
	glm.settle(glm.reserve(batch), { input: 100, output: 20, costNano: 25000 });
	seedApproved(db, 5000);
	expandLedger(db);
	assert.equal(billing(db).afterAttempt, 1);
	db.exec('UPDATE expansion SET after_attempt = 0');
	assert.throws(() => billing(db), /expansion/);
	db.exec('UPDATE expansion SET after_attempt = 1');
	assert.equal(billing(db).previousExposureNano, 25000);
	db.exec('UPDATE expansion SET previous_exposure_nano = previous_exposure_nano + 1');
	assert.throws(() => billing(db), /expansion/);
	db.exec('UPDATE expansion SET previous_exposure_nano = previous_exposure_nano - 1');
	db.exec('UPDATE attempts SET cost = cost + 1 WHERE id = 1');
	assert.throws(() => billing(db), /expansion/);
	db.exec('UPDATE attempts SET cost = cost - 1 WHERE id = 1');
	assert.equal(billing(db).previousExposureNano, 25000);
	db.exec('DELETE FROM expansion');
	assert.throws(() => billing(db), /expansion/);
	db.exec('INSERT INTO expansion(id, after_attempt, previous_exposure_nano) VALUES (1, 1, 25000)');
	db.exec('PRAGMA user_version = 1');
	assert.throws(() => billing(db), /expansion/);
	db.exec('PRAGMA user_version = 3');
	assert.throws(() => billing(db), /version/);
	db.exec('PRAGMA user_version = 2');
	assert.equal(billing(db).target, 15000);
	db.exec('DROP TABLE expansion');
	assert.throws(() => billing(db), /expansion/);
});

test('the fresh $4 cap admits one concurrent reservation and is restored after reopening', async (t) => {
	const root = mkdtempSync(join(tmpdir(), 'george-corpus-expansion-'));
	const file = join(root, 'ledger.sqlite');
	let db = new DatabaseSync(file);
	t.after(() => {
		db.close();
		rmSync(root, { recursive: true, force: true });
	});
	createLedger(db);
	const batch = { task: 'clean' as const, count: 1 };
	const teacher = billing(db).account('teacher');
	teacher.settle(teacher.reserve(batch), { input: 100, output: 20, costNano: 25000 });
	seedApproved(db, 5000);
	expandLedger(db);
	db.close();
	db = new DatabaseSync(file);
	const expanded = billing(db);
	assert.deepEqual(
		[expanded.target, expanded.capNano, expanded.afterAttempt, expanded.previousExposureNano],
		[15000, 4_000_000_000, 1, 25000],
	);
	while (expanded.available('teacher') > 1) expanded.account('teacher').reserve(batch);
	assert.equal(expanded.available('teacher'), 1);
	const provider = t.mock.method(
		globalThis,
		'fetch',
		async () => new Response(null, { status: 401 }),
	);
	const run = () => requestBatch(batch, expanded.account('teacher'), models.teacher, 'dummy');
	const results = await Promise.allSettled([run(), run()]);
	assert.equal(provider.mock.callCount(), 1);
	assert.deepEqual(
		results.map((r) => r.status === 'rejected' && r.reason.message),
		['DeepInfra returned HTTP 401.', 'Corpus spending limit reached.'],
	);
	db.close();
	db = new DatabaseSync(file);
	const restored = billing(db);
	assert.deepEqual(
		[restored.target, restored.capNano, restored.afterAttempt, restored.previousExposureNano],
		[15000, 4_000_000_000, 1, 25000],
	);
	assert.equal(restored.available('teacher'), 0);
	assert.throws(() => restored.account('teacher').reserve(batch), /spending limit/);
	assert.throws(() => expandLedger(db), /version/);
	assert.equal(billing(db).capNano, 4_000_000_000);
});
