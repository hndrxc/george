import assert from 'node:assert/strict';
import { DatabaseSync } from 'node:sqlite';
import { type TestContext, test } from 'node:test';
import workplace from '../eval/workplace.ts';
import { approvedRows } from '../pilot/exportRows.ts';
import { createLedger } from '../pilot/ledger.ts';
import { identify } from '../pilot/pipeline.ts';
import { teachers } from '../pilot/teacher.ts';
import type { Task } from '../pilot/types.ts';

const corrections: Task[] = ['grammar', 'wrongWord', 'protected'];

const cleanText = 'The amber sailboat drifted past the lighthouse at dusk yesterday evening.';
const grammarInput = 'She go to school every day by bus.';
const grammarOutput = 'She goes to school every day by bus.';
const formalInput =
	'We will work out the total number of points before writing the short match report.';
const formalOutput =
	'We will calculate the total number of points before writing the short match report.';
const friendlierInput = 'The draft is ready, so send me the final notes.';
const friendlierOutput = 'The draft is ready, so could you pass along the final notes to me?';
const generatedClean =
	'The quarterly newsletter arrives in printed envelopes every Monday morning.';

function check(task: Task, fields: Record<string, string> = {}) {
	return JSON.stringify({
		input: corrections.includes(task) ? 'error' : 'correct',
		output: 'correct',
		meaning: 'same',
		change: 'clear',
		note: 'checked',
		...fields,
	});
}

function ledger(t: TestContext) {
	const db = new DatabaseSync(':memory:');
	t.after(() => db.close());
	createLedger(db);
	return db;
}

type AttemptSeed = {
	role?: string;
	model?: string;
	task?: string;
	style?: string | null;
	seed?: number | null;
	input?: number | null;
	output?: number | null;
	error?: string | null;
};

function addAttempt(db: DatabaseSync, seed: AttemptSeed = {}) {
	const role = seed.role ?? 'teacher';
	const model =
		seed.model ??
		(role === 'teacher' ? teachers['deepseek-low'].model : teachers['deepseek-none'].model);
	const result = db
		.prepare(
			`INSERT INTO attempts(role, model, task, count, style, seed, cost, input, output, error)
			VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
		)
		.run(
			role,
			model,
			seed.task ?? 'clean',
			8,
			seed.style === undefined ? 'email' : seed.style,
			seed.seed === undefined ? 1 : seed.seed,
			1000,
			seed.input === undefined ? 100 : seed.input,
			seed.output === undefined ? 20 : seed.output,
			seed.error ?? null,
		);
	return Number(result.lastInsertRowid);
}

type PairSeed = {
	task?: Task;
	input: string;
	output: string;
	source?: string;
	attempt?: number | null;
	glm?: string | null;
	qwen4?: string | null;
	verdict?: string | null;
	exclusion?: string | null;
	id?: string;
};

function addPair(db: DatabaseSync, pair: PairSeed) {
	const task = pair.task ?? 'clean';
	const id = pair.id ?? identify(task, pair).id;
	db.prepare(
		`INSERT INTO pairs(id, task, input, output, source, attempt, glm, qwen4, verdict, exclusion)
		VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
	).run(
		id,
		task,
		pair.input,
		pair.output,
		pair.source ?? 'pilot-qwen',
		pair.attempt ?? null,
		pair.glm === undefined ? check(task) : pair.glm,
		pair.qwen4 === undefined ? check(task) : pair.qwen4,
		pair.verdict === undefined ? 'approve' : pair.verdict,
		pair.exclusion ?? null,
	);
	return id;
}

test('exports pilot and generated rows in id order with recorded provenance', (t) => {
	const db = ledger(t);
	const pilotQwen = addPair(db, { input: cleanText, output: cleanText, source: 'pilot-qwen' });
	const pilotDeepseek = addPair(db, {
		task: 'grammar',
		input: grammarInput,
		output: grammarOutput,
		source: 'pilot-deepseek',
	});
	const teacherAttempt = addAttempt(db, {
		role: 'teacher',
		task: 'formal',
		style: 'email',
		seed: 9,
	});
	const generatedTeacher = addPair(db, {
		task: 'formal',
		input: formalInput,
		output: formalOutput,
		source: 'deepseek-low',
		attempt: teacherAttempt,
	});
	const rewriterAttempt = addAttempt(db, {
		role: 'rewriter',
		task: 'friendlier',
		style: 'chat',
		seed: 4,
	});
	const generatedRewriter = addPair(db, {
		task: 'friendlier',
		input: friendlierInput,
		output: friendlierOutput,
		source: 'deepseek-none',
		attempt: rewriterAttempt,
	});
	const cleanAttempt = addAttempt(db, { role: 'clean', task: 'clean', style: 'facts', seed: 2 });
	const generatedCleanId = addPair(db, {
		input: generatedClean,
		output: generatedClean,
		source: 'deepseek-none',
		attempt: cleanAttempt,
	});
	const rows = approvedRows(db);
	const expected = [
		pilotQwen,
		pilotDeepseek,
		generatedTeacher,
		generatedRewriter,
		generatedCleanId,
	];
	assert.deepEqual(
		rows.map((row) => row.id),
		[...expected].sort(),
	);
	const byId = new Map(rows.map((row) => [row.id, row]));
	assert.deepEqual(byId.get(pilotQwen)?.provenance, {
		source: 'pilot-qwen',
		model: teachers.qwen.model,
		reasoning: null,
		attempt: null,
		style: null,
		seed: null,
	});
	assert.deepEqual(byId.get(pilotDeepseek)?.provenance, {
		source: 'pilot-deepseek',
		model: teachers['deepseek-low'].model,
		reasoning: 'low',
		attempt: null,
		style: null,
		seed: null,
	});
	assert.deepEqual(byId.get(generatedTeacher)?.provenance, {
		source: 'deepseek-low',
		model: teachers['deepseek-low'].model,
		reasoning: 'low',
		attempt: teacherAttempt,
		style: 'email',
		seed: 9,
	});
	assert.deepEqual(byId.get(generatedRewriter)?.provenance, {
		source: 'deepseek-none',
		model: teachers['deepseek-none'].model,
		reasoning: 'none',
		attempt: rewriterAttempt,
		style: 'chat',
		seed: 4,
	});
	assert.deepEqual(byId.get(generatedCleanId)?.provenance, {
		source: 'deepseek-none',
		model: teachers['deepseek-none'].model,
		reasoning: 'none',
		attempt: cleanAttempt,
		style: 'facts',
		seed: 2,
	});
	assert.deepEqual(
		rows.map(({ id, task, input, output }) => ({ id, task, input, output })),
		rows.map((row) => identify(row.task, row)),
	);
});

test('exports only approved rows and skips excluded rows', (t) => {
	const db = ledger(t);
	const approved = addPair(db, { input: cleanText, output: cleanText });
	addPair(db, {
		input: generatedClean,
		output: generatedClean,
		verdict: 'excluded',
		exclusion: 'flagged after review',
	});
	assert.deepEqual(
		approvedRows(db).map((row) => row.id),
		[approved],
	);
});

test('accepts the historical tone review with an optional input', (t) => {
	const db = ledger(t);
	const attempt = addAttempt(db, { role: 'rewriter', task: 'formal' });
	const id = addPair(db, {
		task: 'formal',
		input: formalInput,
		output: formalOutput,
		source: 'deepseek-none',
		attempt,
		glm: check('formal', { input: 'optional' }),
		qwen4: check('formal', { input: 'optional' }),
	});
	assert.deepEqual(
		approvedRows(db).map((row) => row.id),
		[id],
	);
});

test('fails closed while any pair is pending', (t) => {
	const db = ledger(t);
	addPair(db, { input: cleanText, output: cleanText });
	addPair(db, {
		input: generatedClean,
		output: generatedClean,
		verdict: null,
		qwen4: null,
	});
	assert.throws(() => approvedRows(db));
});

test('fails closed on missing, invalid, rejected and malformed reviews', (t) => {
	const cases: { glm?: string; qwen4?: string; task?: Task; input?: string; output?: string }[] = [
		{ glm: '{}' },
		{ qwen4: '{}' },
		{ glm: check('clean', { output: 'bogus' }) },
		{ qwen4: check('clean', { meaning: 'bogus' }) },
		{ glm: 'null' },
		{ glm: '{' },
		{
			task: 'grammar',
			input: grammarInput,
			output: grammarOutput,
			glm: check('grammar', { input: 'correct' }),
		},
		{
			task: 'grammar',
			input: grammarInput,
			output: grammarOutput,
			qwen4: check('grammar', { change: 'wrong' }),
		},
	];
	for (const item of cases) {
		const db = ledger(t);
		addPair(db, {
			task: item.task,
			input: item.input ?? cleanText,
			output: item.output ?? item.input ?? cleanText,
			glm: item.glm,
			qwen4: item.qwen4,
		});
		assert.throws(() => approvedRows(db), JSON.stringify(item));
	}
});

test('fails closed on stale provenance and unconfirmed attempts', (t) => {
	const seeds: AttemptSeed[] = [
		{ seed: 0 },
		{ seed: null },
		{ style: null },
		{ style: 'bogus' },
		{ model: teachers.qwen.model },
		{ task: 'grammar' },
		{ error: 'request failed' },
		{ input: null, output: null },
		{ role: 'rewriter', model: teachers['deepseek-low'].model },
		{ role: 'clean', model: teachers['deepseek-low'].model },
		{ role: 'glm', model: teachers['deepseek-low'].model },
	];
	for (const seed of seeds) {
		const db = ledger(t);
		const attempt = addAttempt(db, {
			...seed,
			role: seed.role ?? 'teacher',
			task: seed.task ?? 'formal',
		});
		addPair(db, {
			task: 'formal',
			input: formalInput,
			output: formalOutput,
			source: 'deepseek-low',
			attempt,
		});
		assert.throws(() => approvedRows(db), JSON.stringify(seed));
	}
});

test('fails closed when deepseek-none roles do not match the task', (t) => {
	const cases = [
		{ role: 'rewriter', task: 'grammar' as Task, input: grammarInput, output: grammarOutput },
		{ role: 'clean', task: 'formal' as Task, input: formalInput, output: formalOutput },
		{
			role: 'teacher',
			task: 'friendlier' as Task,
			input: friendlierInput,
			output: friendlierOutput,
		},
		{
			role: 'rewriter',
			task: 'clean' as Task,
			input: generatedClean,
			output: generatedClean,
		},
	];
	for (const item of cases) {
		const db = ledger(t);
		const attempt = addAttempt(db, {
			role: item.role,
			model: teachers['deepseek-none'].model,
			task: item.task,
		});
		addPair(db, {
			task: item.task,
			input: item.input,
			output: item.output,
			source: 'deepseek-none',
			attempt,
		});
		assert.throws(() => approvedRows(db), JSON.stringify(item));
	}
});

test('fails closed on pilot rows with attempts and generated rows without one', (t) => {
	const pilotDb = ledger(t);
	const attempt = addAttempt(pilotDb, { role: 'teacher', task: 'clean' });
	addPair(pilotDb, { input: cleanText, output: cleanText, source: 'pilot-qwen', attempt });
	assert.throws(() => approvedRows(pilotDb));
	const missingDb = ledger(t);
	addPair(missingDb, { input: cleanText, output: cleanText, source: 'deepseek-low' });
	assert.throws(() => approvedRows(missingDb));
	const unknownDb = ledger(t);
	addPair(unknownDb, { input: cleanText, output: cleanText, source: 'test' });
	assert.throws(() => approvedRows(unknownDb));
});

test('fails closed on id mismatch, invalid rows and exclusions on approved rows', (t) => {
	const idDb = ledger(t);
	addPair(idDb, { input: cleanText, output: cleanText, id: '0'.repeat(20) });
	assert.throws(() => approvedRows(idDb));
	const invalidDb = ledger(t);
	addPair(invalidDb, { input: cleanText, output: generatedClean });
	assert.throws(() => approvedRows(invalidDb));
	const excludedDb = ledger(t);
	addPair(excludedDb, { input: cleanText, output: cleanText, exclusion: 'flagged after review' });
	assert.throws(() => approvedRows(excludedDb));
});

test('fails closed on benchmark and duplicate pairs', (t) => {
	const benchmarkDb = ledger(t);
	const benchmark = workplace[1].text;
	addPair(benchmarkDb, { input: benchmark, output: benchmark });
	assert.throws(() => approvedRows(benchmarkDb));
	const duplicateDb = ledger(t);
	addPair(duplicateDb, {
		input: 'The kittens sleep beside the wooden basket near the porch.',
		output: 'The kittens sleep beside the wooden basket near the porch.',
	});
	addPair(duplicateDb, {
		input: 'The kittens sleep beside the wooden basket near the window.',
		output: 'The kittens sleep beside the wooden basket near the window.',
	});
	assert.throws(() => approvedRows(duplicateDb));
});
