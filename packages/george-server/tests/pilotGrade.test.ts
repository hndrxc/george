import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { type TestContext, test } from 'node:test';
import { decide, gradeRows, reviewBatches, reviewers } from '../pilot/grade.ts';
import { runPilot } from '../pilot/pipeline.ts';
import { type Attempt, reserveNano, teachers } from '../pilot/teacher.ts';
import type { Row, Task } from '../pilot/types.ts';

type Asked = { pair: number; input: string; output: string };
type Entry = {
	pair: number;
	input: string;
	output: string;
	meaning: string | Record<string, string>;
	change: string;
	note: string;
};

const tasks: Task[] = [
	'clean',
	'grammar',
	'protected',
	'wrongWord',
	'formal',
	'friendlier',
	'shorter',
	'clearer',
];
const corrections: Task[] = ['grammar', 'protected', 'wrongWord'];

function row(id: string, task: Task, input: string, output: string): Row {
	return { id, task, input, output };
}

function good(task: Task) {
	return {
		input: corrections.includes(task) ? 'error' : 'correct',
		output: 'correct',
		meaning: 'same',
		change: 'clear',
	};
}

function entry(
	pair: number,
	task: Task,
	fields: Partial<Omit<Entry, 'pair' | 'note'>> = {},
): Entry {
	return { pair, ...good(task), ...fields, note: 'checked' };
}

function directory(t: TestContext) {
	const dir = mkdtempSync(join(tmpdir(), 'george-grade-'));
	t.after(() => rmSync(dir, { recursive: true, force: true }));
	return dir;
}

function install(
	t: TestContext,
	handler: (model: string, rows: Asked[], call: number) => Entry[] | string,
) {
	const bodies: string[] = [];
	const calls = new Map<string, number>();
	const provider = t.mock.method(
		globalThis,
		'fetch',
		async (...[, init]: Parameters<typeof fetch>) => {
			const text = String(init?.body);
			bodies.push(text);
			const request: { model: string; messages: { role: string; content: string }[] } =
				JSON.parse(text);
			const content = request.messages[1].content;
			const rows: Asked[] = [];
			for (const match of content.matchAll(
				/^(\d+)\. (?:TEXT|INPUT): ([^\n]*)(?:\n {3}OUTPUT: ([^\n]*))?$/gm,
			))
				rows.push({
					pair: Number(match[1]),
					input: match[2],
					output: match[3] ?? match[2],
				});
			const call = calls.get(request.model) ?? 0;
			calls.set(request.model, call + 1);
			const result = handler(request.model, rows, call);
			return Response.json({
				model: request.model,
				usage: { prompt_tokens: 100, completion_tokens: 20 },
				choices: [
					{
						finish_reason: 'stop',
						message: {
							content: typeof result === 'string' ? result : JSON.stringify({ checks: result }),
						},
					},
				],
			});
		},
	);
	return { provider, bodies };
}

test('decide follows the strict mapping', () => {
	const base = { input: 'correct', output: 'correct', meaning: 'same', change: 'clear' };
	assert.equal(decide('grammar', { ...base, input: 'correct' }), 'incorrect');
	assert.equal(decide('grammar', { ...base, input: 'optional' }), 'ambiguous');
	assert.equal(decide('formal', { ...base, meaning: 'changed' }), 'meaning');
	assert.equal(decide('formal', { ...base, change: 'trivial' }), 'style');
	assert.equal(decide('formal', { ...base, input: 'optional' }), 'approve');
	assert.equal(decide('formal', { ...base, input: 'error' }), 'style');
	assert.equal(decide('clean', { ...base, input: 'error' }), 'incorrect');
	for (const task of tasks) assert.equal(decide(task, good(task)), 'approve', task);
});

test('qwen4 only receives glm-approved rows and a second run sends nothing', async (t) => {
	const approved = row(
		'approved',
		'grammar',
		'She go to school every day.',
		'She goes to school every day.',
	);
	const rejected = row(
		'rejected',
		'grammar',
		'He goes to work every day.',
		'He go to work every day.',
	);
	const rows = [approved, rejected];
	const { provider, bodies } = install(t, (model, asked) =>
		asked.map((item) =>
			entry(
				item.pair,
				'grammar',
				model === reviewers.glm.model && item.input === rejected.input ? { input: 'correct' } : {},
			),
		),
	);
	const grades: Parameters<typeof gradeRows>[1] = {};
	const verdicts = await gradeRows(rows, grades, () => {}, 'dummy');
	assert.deepEqual(verdicts, { approved: 'approve', rejected: 'incorrect' });
	const qwenBodies = bodies.filter((body) => body.includes(reviewers.qwen4.model));
	assert.equal(qwenBodies.length, 1);
	assert(qwenBodies[0].includes(approved.input));
	assert(!qwenBodies[0].includes(rejected.input));
	const calls = provider.mock.callCount();
	assert.deepEqual(await gradeRows(rows, grades, () => {}, 'dummy'), verdicts);
	assert.equal(provider.mock.callCount(), calls);
});

test('either reviewer can reject a rewrite on actors, details or intent alone', async (t) => {
	const rows = [
		row('actor', 'clearer', 'The report was filed by our team.', 'The report was filed.'),
		row('fact', 'clearer', 'We packed the box with the blue lid.', 'We packed the box.'),
		row('intent', 'clearer', 'A call would be helpful.', 'Call me.'),
		row('safe', 'clearer', 'The proof was checked by the editor.', 'The editor checked the proof.'),
	];
	const unchanged = { actors: 'same', facts: 'same', intent: 'same' };
	install(t, (model, asked) =>
		asked.map(({ input, pair }) => {
			const meaning = { ...unchanged };
			if (input === rows[0].input) meaning.actors = 'changed';
			if (input === rows[1].input && model === reviewers.qwen4.model) meaning.facts = 'uncertain';
			if (input === rows[2].input) meaning.intent = 'changed';
			return entry(pair, 'clearer', { meaning });
		}),
	);
	const grades: Parameters<typeof gradeRows>[1] = {};
	assert.deepEqual(await gradeRows(rows, grades, () => {}, 'dummy'), {
		actor: 'meaning',
		fact: 'meaning',
		intent: 'meaning',
		safe: 'approve',
	});
	assert.deepEqual(Object.keys(grades.qwen4?.checks ?? {}), ['fact', 'safe']);
});

test('an incomplete rewrite comparison cannot approve a pair', async (t) => {
	const rewrite = row('request', 'formal', 'Can you fix the issue?', 'Fix the issue.');
	install(t, (_, __, call) => [
		entry(1, 'formal', {
			meaning:
				call === 0
					? { actors: 'same', facts: 'same' }
					: { actors: 'same', facts: 'same', intent: 'changed' },
		}),
	]);
	assert.deepEqual(await gradeRows([rewrite], {}, () => {}, 'dummy'), { request: 'meaning' });
});

for (const kind of ['incomplete', 'duplicated'] as const) {
	test(`a ${kind} pair list is retried, not accepted`, async (t) => {
		const rows = [
			row('one', 'grammar', 'She go to school.', 'She goes to school.'),
			row('two', 'grammar', 'He go to work.', 'He goes to work.'),
		];
		const { bodies } = install(t, (model, asked, call) => {
			if (model === reviewers.glm.model && call === 0)
				return kind === 'incomplete'
					? [entry(1, 'grammar')]
					: [entry(1, 'grammar'), entry(1, 'grammar')];
			return asked.map((item) => entry(item.pair, 'grammar'));
		});
		const grades: Parameters<typeof gradeRows>[1] = {};
		assert.deepEqual(await gradeRows(rows, grades, () => {}, 'dummy'), {
			one: 'approve',
			two: 'approve',
		});
		assert.equal(bodies.filter((body) => body.includes(reviewers.glm.model)).length, 2);
		assert.equal(grades.glm?.attempts.length, 2);
		assert(grades.glm?.attempts[0].error);
		assert(!grades.glm?.attempts[1].error);
	});
}

test('exhausted malformed list responses are split into halves', async (t) => {
	const rows = [
		row('one', 'grammar', 'She go to school every day.', 'She goes to school every day.'),
		row('two', 'grammar', 'He go to the office every day.', 'He goes to the office every day.'),
		row('three', 'grammar', 'They go to the park every day.', 'They goes to the park every day.'),
		row('four', 'grammar', 'We go to the market every day.', 'We goes to the market every day.'),
	];
	const glmAsked: Asked[][] = [];
	const { bodies } = install(t, (model, asked) => {
		if (model !== reviewers.glm.model)
			return asked.map((item) =>
				entry(item.pair, 'grammar', item.input === rows[2].input ? { input: 'optional' } : {}),
			);
		glmAsked.push(asked);
		if (asked.length === rows.length) return '{"checks":[{"pair":1,"input":"correct",';
		return asked.map((item) =>
			entry(
				item.pair,
				'grammar',
				item.input === rows[1].input || item.input === rows[3].input ? { input: 'correct' } : {},
			),
		);
	});
	const grades: Parameters<typeof gradeRows>[1] = {};
	assert.deepEqual(await gradeRows(rows, grades, () => {}, 'dummy'), {
		one: 'approve',
		two: 'incorrect',
		three: 'ambiguous',
		four: 'incorrect',
	});
	assert.deepEqual(
		glmAsked.map((asked) => asked.map((item) => item.pair)),
		[
			[1, 2, 3, 4],
			[1, 2, 3, 4],
			[1, 2, 3, 4],
			[1, 2],
			[1, 2],
		],
	);
	assert.deepEqual(
		glmAsked.slice(3).map((asked) => asked.map((item) => item.input)),
		[
			[rows[0].input, rows[1].input],
			[rows[2].input, rows[3].input],
		],
	);
	assert.deepEqual(
		grades.glm?.attempts.map((attempt) => attempt.count),
		[4, 4, 4, 2, 2],
	);
	assert.deepEqual(
		grades.glm?.attempts.map((attempt) => Boolean(attempt.error)),
		[true, true, true, false, false],
	);
	assert.deepEqual(
		Object.keys(grades.glm?.checks ?? {}),
		rows.map((item) => item.id),
	);
	assert.deepEqual(Object.keys(grades.qwen4?.checks ?? {}), ['one', 'three']);
	assert.equal(bodies.filter((body) => body.includes(reviewers.glm.model)).length, 5);
	const qwenBodies = bodies.filter((body) => body.includes(reviewers.qwen4.model));
	assert.equal(qwenBodies.length, 1);
	assert(qwenBodies[0].includes(rows[0].input));
	assert(qwenBodies[0].includes(rows[2].input));
	assert(!qwenBodies[0].includes(rows[1].input));
	assert(!qwenBodies[0].includes(rows[3].input));
});

test('a request is not sent when it could cross the reviewer cap', async (t) => {
	const provider = t.mock.method(globalThis, 'fetch');
	const reserve = reserveNano(reviewers.glm);
	const grades: Parameters<typeof gradeRows>[1] = {
		glm: {
			attempts: Array.from(
				{ length: Math.floor(reviewers.glm.budgetNano / reserve) },
				(): Attempt => ({ task: 'grammar', count: 1 }),
			),
			checks: {},
		},
		qwen4: { attempts: [], checks: {} },
	};
	await assert.rejects(
		gradeRows([row('one', 'grammar', 'She go.', 'She goes.')], grades, () => {}, 'dummy'),
		/spending limit/,
	);
	assert.equal(provider.mock.callCount(), 0);
});

test('reviewBatches preserves order and only groups adjacent same-task rows', () => {
	assert.deepEqual(reviewBatches([]), []);
	const grammar = Array.from({ length: 10 }, (_, i) => row(`grammar${i}`, 'grammar', 'a', 'b'));
	const clean = Array.from({ length: 2 }, (_, i) => row(`clean${i}`, 'clean', 'a', 'a'));
	const later = Array.from({ length: 2 }, (_, i) => row(`later${i}`, 'grammar', 'a', 'b'));
	const formal = Array.from({ length: 9 }, (_, i) => row(`formal${i}`, 'formal', 'a', 'b'));
	const source = [...grammar, ...clean, ...later, ...formal];
	function* queued(): Iterable<Row> {
		yield* source;
	}
	const batches = reviewBatches(queued());
	assert.deepEqual(
		batches.map((batch) => batch.map((item) => item.id)),
		[
			grammar.slice(0, 8).map((item) => item.id),
			grammar.slice(8).map((item) => item.id),
			clean.map((item) => item.id),
			later.map((item) => item.id),
			formal.slice(0, 8).map((item) => item.id),
			formal.slice(8).map((item) => item.id),
		],
	);
	assert.deepEqual(batches.flat(), source);
});

test('reviewBatches splits long escaped pairs and isolates oversize rows', () => {
	const escaped = '"\\a'.repeat(400);
	const long = Array.from({ length: 4 }, (_, i) =>
		row(`long${i}`, 'formal', `${i}${escaped}`, escaped),
	);
	const huge = row('huge', 'formal', 'a'.repeat(10000), 'b');
	const tail = row('tail', 'formal', 'a', 'b');
	const batches = reviewBatches([...long, huge, tail]);
	assert.deepEqual(
		batches.map((batch) => batch.length),
		[1, 1, 1, 1, 1, 1],
	);
	assert.deepEqual(
		batches.map((batch) => batch[0].id),
		[...long.map((item) => item.id), 'huge', 'tail'],
	);
});

test('long rewrite pairs are split within reviewer caps and retried when incomplete', async (t) => {
	const pattern = '"\\a'.repeat(300);
	const rows = Array.from({ length: 6 }, (_, i) =>
		row(`long${i}`, 'formal', `${i} ${pattern}`, pattern),
	);
	const unchanged = { actors: 'same', facts: 'same', intent: 'same' };
	const { bodies } = install(t, (model, _asked, call) => {
		if (model === reviewers.glm.model && call === 0) return [];
		return _asked.map(({ pair }) => entry(pair, 'formal', { meaning: unchanged }));
	});
	const grades: Parameters<typeof gradeRows>[1] = {};
	assert.deepEqual(
		await gradeRows(rows, grades, () => {}, 'dummy'),
		Object.fromEntries(rows.map((item) => [item.id, 'approve'])),
	);
	assert(bodies.length > rows.length);
	for (const body of bodies) {
		const request = JSON.parse(body) as { messages: unknown; response_format: unknown };
		const bytes =
			Buffer.byteLength(JSON.stringify([request.messages, request.response_format])) + 512;
		assert(bytes <= reviewers.glm.maxInput);
		assert(bytes <= reviewers.qwen4.maxInput);
	}
	assert(grades.glm?.attempts.some((attempt) => attempt.error));
});

test('grade writes verdicts without applying them, then review applies them', async (t) => {
	const dir = directory(t);
	const input = 'The yellow sailboat drifted across the bay at sunset.';
	const id = createHash('sha256')
		.update(JSON.stringify(['clean', input, input]))
		.digest('hex')
		.slice(0, 20);
	writeFileSync(
		join(dir, 'state.json'),
		JSON.stringify({
			teacher: teachers.qwen.model,
			attempts: [{ task: 'clean', count: 1, usage: { input: 100, output: 20, costNano: 20000 } }],
			rows: [{ id, task: 'clean', input, output: input }],
			reviews: {},
			rejected: {},
		}),
	);
	install(t, (_model, asked) => asked.map((item) => entry(item.pair, 'clean')));
	const before = await runPilot(dir, 'status', teachers.qwen);
	assert(!('gradingUSD' in before));
	const graded = await runPilot(dir, 'grade', teachers.qwen, 'dummy');
	assert.equal(Object.keys(graded).at(-1), 'gradingUSD');
	assert.deepEqual(JSON.parse(readFileSync(join(dir, 'verdicts.json'), 'utf8')), {
		[id]: 'approve',
	});
	const state: { reviews: Record<string, string> } = JSON.parse(
		readFileSync(join(dir, 'state.json'), 'utf8'),
	);
	assert.deepEqual(state.reviews, {});
	const grades: Parameters<typeof gradeRows>[1] = JSON.parse(
		readFileSync(join(dir, 'grades.json'), 'utf8'),
	);
	assert(grades.glm?.checks[id]);
	assert(grades.qwen4?.checks[id]);
	const reviewed = await runPilot(dir, 'review', teachers.qwen);
	assert.equal(reviewed.pending, 0);
	assert.equal(reviewed.verdicts.approve, 1);
});
