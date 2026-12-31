import assert from 'node:assert/strict';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { test } from 'node:test';
import {
	billing,
	capNano,
	createLedger,
	expandLedger,
	models,
	scaleLedger,
} from '../pilot/ledger.ts';
import { reserveNano, teachers } from '../pilot/teacher.ts';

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

function ledgerV2(db: DatabaseSync) {
	createLedger(db);
	const batch = { task: 'clean' as const, count: 1 };
	const before = billing(db);
	const glm = before.account('glm');
	glm.settle(glm.reserve(batch), { input: 100, output: 20, costNano: 25000 });
	before.account('qwen4').reserve(batch);
	const teacher = before.account('teacher');
	teacher.settle(teacher.reserve(batch), { input: 100, output: 20, costNano: 25000 });
	seedApproved(db, 5000);
	expandLedger(db);
	const expanded = billing(db);
	const stageTeacher = expanded.account('teacher');
	stageTeacher.settle(stageTeacher.reserve({ task: 'grammar', count: 1 }), {
		input: 100,
		output: 20,
		costNano: 25000,
	});
	expanded.account('rewriter').reserve({ task: 'shorter', count: 8 });
	const judge = expanded.account('glm');
	judge.settle(judge.reserve(batch), { input: 100, output: 20, costNano: 25000 });
	seedApproved(db, 10000, 5000);
	db.exec("UPDATE pairs SET attempt = 1 WHERE id = 'pair-0'");
	db.exec("UPDATE pairs SET attempt = 3 WHERE id = 'pair-4999'");
	db.exec("UPDATE pairs SET attempt = 4 WHERE id = 'pair-5000'");
	const first = 50000 + reserveNano(models.qwen4);
	const second = 50000 + reserveNano(models.rewriter);
	return { first, second, previous: first + second };
}

test('scaling applies exclusions across both past stages, preserves checks and rejects stale accounts', (t) => {
	const db = new DatabaseSync(':memory:');
	t.after(() => db.close());
	const { previous } = ledgerV2(db);
	const stale = billing(db).account('teacher');
	const staleSettle = billing(db).account('glm');
	const before = db.prepare("SELECT glm, qwen4, attempt FROM pairs WHERE id = 'pair-0'").get();
	const beforeSecond = db
		.prepare("SELECT glm, qwen4, attempt FROM pairs WHERE id = 'pair-5000'")
		.get();
	scaleLedger(
		db,
		new Map([
			['pair-0', 'first-stage flag'],
			['pair-4999', 'first-stage teacher flag'],
			['pair-5000', 'second-stage flag'],
			['pair-14999', 'unattributed flag'],
		]),
	);
	const scaled = billing(db);
	assert.deepEqual(
		[scaled.target, scaled.capNano, scaled.afterAttempt, scaled.previousExposureNano],
		[45000, 12_000_000_000, 6, previous],
	);
	assert.equal(Number(db.prepare('PRAGMA user_version').get()?.user_version ?? 0), 3);
	assert.equal(
		Number(db.prepare("SELECT count(*) AS n FROM pairs WHERE verdict = 'approve'").get()?.n ?? 0),
		14996,
	);
	assert.equal(
		Number(db.prepare('SELECT count(*) AS n FROM pairs WHERE verdict IS NULL').get()?.n ?? 0),
		0,
	);
	for (const [id, reason] of [
		['pair-0', 'first-stage flag'],
		['pair-4999', 'first-stage teacher flag'],
		['pair-5000', 'second-stage flag'],
		['pair-14999', 'unattributed flag'],
	] as const) {
		const row = db.prepare('SELECT verdict, exclusion, glm, qwen4 FROM pairs WHERE id = ?').get(id);
		assert.deepEqual(
			[row?.verdict, row?.exclusion, row?.glm, row?.qwen4],
			['excluded', reason, '{}', '{}'],
		);
	}
	const firstRow = db.prepare("SELECT glm, qwen4, attempt FROM pairs WHERE id = 'pair-0'").get();
	const secondRow = db
		.prepare("SELECT glm, qwen4, attempt FROM pairs WHERE id = 'pair-5000'")
		.get();
	assert.deepEqual(
		[firstRow?.glm, firstRow?.qwen4, firstRow?.attempt],
		[before?.glm, before?.qwen4, before?.attempt],
	);
	assert.deepEqual(
		[secondRow?.glm, secondRow?.qwen4, secondRow?.attempt],
		[beforeSecond?.glm, beforeSecond?.qwen4, beforeSecond?.attempt],
	);
	assert.equal(
		scaled.available('teacher'),
		Math.floor(12_000_000_000 / reserveNano(models.teacher)),
	);
	assert.throws(() => stale.reserve({ task: 'grammar', count: 1 }), /changed during billing/);
	assert.throws(
		() => staleSettle.settle(6, { input: 100, output: 20, costNano: 25000 }),
		/changed during billing/,
	);
	assert.equal(db.prepare('SELECT count(*) AS n FROM attempts').get()?.n, 6);
	assert.throws(
		() => scaled.account('qwen4').settle(2, { input: 100, output: 20, costNano: 25000 }),
		/reservation/,
	);
	assert.throws(
		() => scaled.account('rewriter').settle(5, { input: 100, output: 20, costNano: 25000 }),
		/reservation/,
	);
	assert.throws(
		() => scaled.account('glm').settle(6, { input: 100, output: 20, costNano: 25000 }),
		/reservation/,
	);
	const held = db.prepare('SELECT cost, input FROM attempts WHERE id = 5').get();
	assert.equal(held?.input, null);
	assert.equal(held?.cost, reserveNano(models.rewriter));
	assert.throws(() => expandLedger(db), /version/);
	assert.throws(() => scaleLedger(db, new Map()), /version 2/);
	assert.equal(billing(db).previousExposureNano, previous);
});

test('scaling exclusions roll back atomically on invalid, empty or non-approved IDs', (t) => {
	const db = new DatabaseSync(':memory:');
	t.after(() => db.close());
	const { first } = ledgerV2(db);
	assert.throws(
		() =>
			scaleLedger(
				db,
				new Map([
					['pair-0', 'valid first'],
					['pair-missing', 'invalid second'],
				]),
			),
		/approved ID/,
	);
	let row = db.prepare("SELECT verdict, exclusion FROM pairs WHERE id = 'pair-0'").get();
	assert.deepEqual([row?.verdict, row?.exclusion], ['approve', null]);
	assert.equal(Number(db.prepare('PRAGMA user_version').get()?.user_version ?? 0), 2);
	assert.equal(
		db.prepare("SELECT name FROM sqlite_master WHERE type = 'table' AND name = 'scale'").get(),
		undefined,
	);
	assert.equal(billing(db).previousExposureNano, first);
	assert.throws(() => scaleLedger(db, new Map([['pair-0', '   ']])), /approved ID/);
	assert.throws(
		() => scaleLedger(db, new Map([['pair-0', undefined as unknown as string]])),
		/approved ID/,
	);
	db.exec(
		"UPDATE pairs SET verdict = 'excluded', exclusion = 'already excluded' WHERE id = 'pair-1'",
	);
	seedApproved(db, 1, 15000);
	assert.throws(
		() =>
			scaleLedger(
				db,
				new Map([
					['pair-0', 'valid first'],
					['pair-1', 'already excluded'],
				]),
			),
		/approved ID/,
	);
	row = db.prepare("SELECT verdict, exclusion FROM pairs WHERE id = 'pair-0'").get();
	assert.deepEqual([row?.verdict, row?.exclusion], ['approve', null]);
	assert.deepEqual(
		[
			billing(db).target,
			billing(db).capNano,
			billing(db).afterAttempt,
			billing(db).previousExposureNano,
		],
		[15000, 4_000_000_000, 3, first],
	);
	assert.equal(Number(db.prepare('PRAGMA user_version').get()?.user_version ?? 0), 2);
});

test('scaling refuses version 1, short counts and pending pairs without leaving the prior stage', (t) => {
	const version1 = new DatabaseSync(':memory:');
	const short = new DatabaseSync(':memory:');
	const pending = new DatabaseSync(':memory:');
	t.after(() => {
		version1.close();
		short.close();
		pending.close();
	});
	createLedger(version1);
	seedApproved(version1, 5000);
	assert.throws(() => scaleLedger(version1, new Map()), /version 2/);
	assert.deepEqual(
		[
			billing(version1).target,
			billing(version1).capNano,
			billing(version1).afterAttempt,
			billing(version1).previousExposureNano,
		],
		[5000, capNano, 0, 0],
	);
	createLedger(short);
	seedApproved(short, 5000);
	expandLedger(short);
	seedApproved(short, 9999, 5000);
	assert.throws(() => scaleLedger(short, new Map()), /15000 approved/);
	assert.equal(billing(short).target, 15000);
	assert.equal(Number(short.prepare('PRAGMA user_version').get()?.user_version ?? 0), 2);
	assert.equal(
		short.prepare("SELECT name FROM sqlite_master WHERE type = 'table' AND name = 'scale'").get(),
		undefined,
	);
	createLedger(pending);
	seedApproved(pending, 5000);
	expandLedger(pending);
	seedApproved(pending, 10000, 5000);
	pending
		.prepare(
			"INSERT INTO pairs(id, task, input, output, source) VALUES ('pair-pending', 'clean', 'input', 'output', 'test')",
		)
		.run();
	assert.throws(() => scaleLedger(pending, new Map()), /no pending/);
	assert.equal(billing(pending).target, 15000);
	assert.equal(Number(pending.prepare('PRAGMA user_version').get()?.user_version ?? 0), 2);
});

test('version 3 billing independently verifies both boundaries, historic sums, versions and reservations', (t) => {
	const db = new DatabaseSync(':memory:');
	t.after(() => db.close());
	const { first, previous } = ledgerV2(db);
	scaleLedger(db, new Map());
	assert.deepEqual(
		[
			billing(db).target,
			billing(db).capNano,
			billing(db).afterAttempt,
			billing(db).previousExposureNano,
		],
		[45000, 12_000_000_000, 6, previous],
	);
	db.exec('UPDATE expansion SET previous_exposure_nano = previous_exposure_nano + 1');
	assert.throws(() => billing(db), /expansion/);
	db.exec('UPDATE expansion SET previous_exposure_nano = previous_exposure_nano - 1');
	assert.equal(billing(db).previousExposureNano, previous);
	db.exec('UPDATE scale SET previous_exposure_nano = previous_exposure_nano + 1');
	assert.throws(() => billing(db), /expansion/);
	db.exec('UPDATE scale SET previous_exposure_nano = previous_exposure_nano - 1');
	db.exec('UPDATE scale SET after_attempt = 5');
	assert.throws(() => billing(db), /expansion/);
	db.exec('UPDATE scale SET after_attempt = 6');
	db.exec('UPDATE expansion SET after_attempt = 0');
	assert.throws(() => billing(db), /expansion/);
	db.exec('UPDATE expansion SET after_attempt = 3');
	assert.equal(billing(db).previousExposureNano, previous);
	db.exec('UPDATE attempts SET cost = cost + 1 WHERE id = 1');
	assert.throws(() => billing(db), /expansion/);
	db.exec('UPDATE attempts SET cost = cost - 1 WHERE id = 1');
	db.exec('UPDATE attempts SET cost = cost + 1 WHERE id = 4');
	assert.throws(() => billing(db), /expansion/);
	db.exec('UPDATE attempts SET cost = cost - 1 WHERE id = 4');
	assert.equal(billing(db).previousExposureNano, previous);
	assert.equal(billing(db).previousExposureNano, first + 50000 + reserveNano(models.rewriter));
	db.exec('DELETE FROM scale');
	assert.throws(() => billing(db), /version/);
	db.exec(
		`INSERT INTO scale(id, after_attempt, previous_exposure_nano) VALUES (1, 6, ${previous})`,
	);
	assert.equal(billing(db).target, 45000);
	db.exec('PRAGMA user_version = 2');
	assert.throws(() => billing(db), /version/);
	db.exec('PRAGMA user_version = 4');
	assert.throws(() => billing(db), /version/);
	db.exec('PRAGMA user_version = 1');
	assert.throws(() => billing(db), /expansion/);
	db.exec('PRAGMA user_version = 3');
	assert.equal(billing(db).target, 45000);
	db.exec('DROP TABLE scale');
	assert.throws(() => billing(db), /version/);
	db.exec(`
		CREATE TABLE scale (
			id INTEGER PRIMARY KEY CHECK (id = 1),
			after_attempt INTEGER NOT NULL CHECK (after_attempt >= 0),
			previous_exposure_nano INTEGER NOT NULL CHECK (previous_exposure_nano >= 0)
		) STRICT;
	`);
	db.prepare('INSERT INTO scale(id, after_attempt, previous_exposure_nano) VALUES (1, 6, ?)').run(
		previous,
	);
	assert.equal(billing(db).target, 45000);
	const held = billing(db).account('teacher');
	const heldId = held.reserve({ task: 'grammar', count: 1 });
	db.exec(`UPDATE attempts SET cost = cost + 1 WHERE id = ${heldId}`);
	assert.throws(() => billing(db), /reservation/);
	db.exec(`UPDATE attempts SET cost = cost - 1 WHERE id = ${heldId}`);
	assert.equal(
		billing(db).available('teacher'),
		Math.floor((12_000_000_000 - reserveNano(models.teacher)) / reserveNano(models.teacher)),
	);
	db.exec("UPDATE attempts SET role = 'clean' WHERE id = 5");
	assert.throws(() => billing(db), /reservation/);
	db.exec("UPDATE attempts SET role = 'rewriter' WHERE id = 5");
	assert.equal(billing(db).target, 45000);
});

test('clean is a separate version 3 clean-only role sharing the rewriter teacher without altering older roles', (t) => {
	const db = new DatabaseSync(':memory:');
	t.after(() => db.close());
	assert.equal(models.clean, teachers['deepseek-none']);
	assert.equal(models.rewriter, teachers['deepseek-none']);
	assert.equal(models.teacher, teachers['deepseek-low']);
	assert.equal(reserveNano(models.clean), reserveNano(models.rewriter));
	assert.notEqual(reserveNano(models.clean), reserveNano(models.teacher));
	createLedger(db);
	assert.throws(() => billing(db).account('clean').reserve({ task: 'clean', count: 1 }), /clean/);
	assert.equal(db.prepare('SELECT count(*) AS n FROM attempts').get()?.n, 0);
	const fresh = new DatabaseSync(':memory:');
	t.after(() => fresh.close());
	ledgerV2(fresh);
	assert.throws(
		() => billing(fresh).account('clean').reserve({ task: 'clean', count: 1 }),
		/clean/,
	);
	assert.equal(fresh.prepare('SELECT count(*) AS n FROM attempts').get()?.n, 6);
	scaleLedger(fresh, new Map());
	const scaled = billing(fresh);
	assert.throws(() => scaled.account('clean').reserve({ task: 'grammar', count: 1 }), /clean/);
	assert.equal(fresh.prepare('SELECT count(*) AS n FROM attempts').get()?.n, 6);
	const clean = scaled.account('clean');
	const cleanId = clean.reserve({ task: 'clean', count: 1 });
	assert.equal(cleanId, 7);
	const held = fresh
		.prepare('SELECT role, model, task, cost, input FROM attempts WHERE id = 7')
		.get();
	assert.deepEqual(
		[held?.role, held?.model, held?.task, held?.cost, held?.input],
		['clean', teachers['deepseek-none'].model, 'clean', reserveNano(models.clean), null],
	);
	assert.throws(
		() => scaled.account('rewriter').settle(cleanId, { input: 100, output: 20, costNano: 25000 }),
		/reservation/,
	);
	assert.equal(fresh.prepare('SELECT input FROM attempts WHERE id = 7').get()?.input, null);
	clean.settle(cleanId, { input: 100, output: 20, costNano: 25000 });
	const teacher = scaled.account('teacher');
	const teacherId = teacher.reserve({ task: 'grammar', count: 1 });
	teacher.settle(teacherId, { input: 100, output: 20, costNano: 25000 });
	const rewriter = scaled.account('rewriter');
	rewriter.reserve({ task: 'shorter', count: 8 });
	const current = 50000 + reserveNano(models.rewriter);
	assert.equal(
		billing(fresh).available('clean'),
		Math.floor((12_000_000_000 - current) / reserveNano(models.clean)),
	);
	fresh.exec("UPDATE attempts SET task = 'grammar' WHERE id = 7");
	assert.throws(() => billing(fresh), /reservation/);
	fresh.exec("UPDATE attempts SET task = 'clean' WHERE id = 7");
	assert.equal(billing(fresh).target, 45000);
	fresh.exec("UPDATE attempts SET role = 'clean' WHERE id = 8");
	assert.throws(() => billing(fresh), /reservation/);
	fresh.exec("UPDATE attempts SET model = 'unexpected' WHERE id = 8");
	assert.throws(() => billing(fresh), /model/);
	fresh.prepare('UPDATE attempts SET model = ? WHERE id = 8').run(models.teacher.model);
	fresh.exec("UPDATE attempts SET role = 'teacher' WHERE id = 8");
	assert.equal(billing(fresh).target, 45000);
});

test('version 3 reservations stop at the separate $12 ceiling and survive reopening with prior holds', (t) => {
	const root = mkdtempSync(join(tmpdir(), 'george-corpus-scale-'));
	const file = join(root, 'ledger.sqlite');
	let db = new DatabaseSync(file);
	t.after(() => {
		db.close();
		rmSync(root, { recursive: true, force: true });
	});
	const { previous } = ledgerV2(db);
	scaleLedger(db, new Map());
	db.close();
	db = new DatabaseSync(file);
	const reopened = billing(db);
	assert.deepEqual(
		[reopened.target, reopened.capNano, reopened.afterAttempt, reopened.previousExposureNano],
		[45000, 12_000_000_000, 6, previous],
	);
	const firstHeld = db.prepare('SELECT cost, input FROM attempts WHERE id = 2').get();
	const secondHeld = db.prepare('SELECT cost, input FROM attempts WHERE id = 5').get();
	assert.deepEqual([firstHeld?.cost, firstHeld?.input], [reserveNano(models.qwen4), null]);
	assert.deepEqual([secondHeld?.cost, secondHeld?.input], [reserveNano(models.rewriter), null]);
	const batch = { task: 'shorter' as const, count: 8 };
	while (reopened.available('rewriter') > 0) reopened.account('rewriter').reserve(batch);
	assert.equal(reopened.available('rewriter'), 0);
	assert.equal(reopened.available('teacher'), 0);
	assert.equal(reopened.available('clean'), 0);
	const current = Number(
		db.prepare('SELECT sum(cost) AS cost FROM attempts WHERE id > 6').get()?.cost ?? 0,
	);
	assert(current <= 12_000_000_000 && current + reserveNano(models.rewriter) > 12_000_000_000);
	assert.throws(
		() => reopened.account('teacher').reserve({ task: 'grammar', count: 1 }),
		/spending limit/,
	);
	const attempts = db.prepare('SELECT count(*) AS n FROM attempts').get()?.n;
	db.close();
	db = new DatabaseSync(file);
	const restored = billing(db);
	assert.deepEqual(
		[restored.target, restored.capNano, restored.afterAttempt, restored.previousExposureNano],
		[45000, 12_000_000_000, 6, previous],
	);
	assert.equal(restored.available('teacher'), 0);
	assert.equal(restored.available('clean'), 0);
	assert.throws(
		() => restored.account('teacher').reserve({ task: 'grammar', count: 1 }),
		/spending limit/,
	);
	assert.throws(
		() => restored.account('clean').reserve({ task: 'clean', count: 1 }),
		/spending limit/,
	);
	assert.throws(
		() => restored.account('rewriter').settle(5, { input: 100, output: 20, costNano: 25000 }),
		/reservation/,
	);
	assert.equal(db.prepare('SELECT count(*) AS n FROM attempts').get()?.n, attempts);
});
