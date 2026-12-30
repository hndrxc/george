import { createHash } from 'node:crypto';
import {
	existsSync,
	mkdirSync,
	readFileSync,
	renameSync,
	unlinkSync,
	writeFileSync,
} from 'node:fs';
import { join } from 'node:path';
import { createDeduplicator } from './duplicates.ts';
import { parseReview, type Verdict } from './review.ts';
import { type Attempt, type Batch, exposure, requestBatch, teacher } from './teacher.ts';
import { type Candidate, type Pair, quotas, type Row, type Task } from './types.ts';
import { validate } from './validate.ts';

type State = {
	teacher: string;
	attempts: Attempt[];
	rows: Row[];
	reviews: Record<string, Verdict>;
	rejected: Record<string, number>;
};

const tasks = Object.keys(quotas) as Task[];

function remaining(state: State) {
	const left = { ...quotas };
	for (const row of state.rows) {
		const verdict = state.reviews[row.id];
		if (!verdict || verdict === 'approve') left[row.task]--;
	}
	return left;
}

function nextBatches(state: State) {
	const left = remaining(state);
	const batches: Batch[] = [];
	for (const task of tasks) {
		for (let count = left[task]; count > 0; count -= 12) {
			batches.push({ task, count: Math.min(count, 12) });
		}
	}
	return batches;
}

function identify(task: Task, pair: Pair): Row {
	const { input, output } = pair;
	const id = createHash('sha256')
		.update(JSON.stringify([task, input, output]))
		.digest('hex')
		.slice(0, 20);
	return { id, task, input, output };
}

function writeAtomic(path: string, data: string) {
	const temp = `${path}.tmp`;
	writeFileSync(temp, data, { mode: 0o600, flush: true });
	renameSync(temp, path);
}

function jsonLines(rows: Row[]) {
	return rows.map((row) => `${JSON.stringify(row)}\n`).join('');
}

function summary(state: State) {
	const verdicts: Record<string, number> = {};
	for (const verdict of Object.values(state.reviews))
		verdicts[verdict] = (verdicts[verdict] ?? 0) + 1;
	const billed = state.attempts.flatMap((attempt) => (attempt.usage ? [attempt.usage] : []));
	return {
		teacher,
		attempts: state.attempts.length,
		unconfirmed: state.attempts.length - billed.length,
		promptTokens: billed.reduce((sum, row) => sum + row.input, 0),
		completionTokens: billed.reduce((sum, row) => sum + row.output, 0),
		usageUSD: billed.reduce((sum, row) => sum + row.costNano, 0) / 1e9,
		exposureUSD: exposure(state.attempts) / 1e9,
		rejected: state.rejected,
		pending: state.rows.length - Object.keys(state.reviews).length,
		verdicts,
		remaining: remaining(state),
	};
}

function verifyState(state: State) {
	if (state.teacher !== teacher || !Array.isArray(state.attempts) || !Array.isArray(state.rows)) {
		throw new Error('Invalid pilot ledger.');
	}
	exposure(state.attempts);
	const duplicate = createDeduplicator();
	const reviewed: Row[] = [];
	const requested = { ...quotas };
	for (const task of tasks) requested[task] = 0;
	for (const { task, count, usage } of state.attempts) {
		if (!Object.hasOwn(quotas, task) || !Number.isInteger(count) || count < 1 || count > 12)
			throw new Error('Invalid request ledger.');
		if (usage) requested[task] += count;
	}
	for (const row of state.rows) {
		const { task, input, output, id } = row;
		if (
			!Object.hasOwn(quotas, task) ||
			Object.keys(row).length !== 4 ||
			--requested[task] < 0 ||
			id !== identify(task, row).id ||
			validate(task, { input, output }) ||
			duplicate(row)
		) {
			throw new Error('Invalid or stale pilot row.');
		}
		if (Object.hasOwn(state.reviews, id)) reviewed.push(row);
	}
	if (reviewed.length || Object.keys(state.reviews).length) parseReview(reviewed, state.reviews);
	if (Object.values(remaining(state)).some((n) => n < 0)) throw new Error('Pilot quota exceeded.');
	return duplicate;
}

async function generate(
	state: State,
	save: () => void,
	key: string,
	duplicate: (candidate: Candidate) => string | null,
) {
	for (let round = 0; round < 5; round++) {
		const batches = nextBatches(state);
		if (!batches.length) return;
		for (let i = 0; i < batches.length; ) {
			const group = batches.slice(i, i + (state.attempts.length ? 4 : 1));
			i += group.length;
			const outcomes = await Promise.allSettled(
				group.map(async (batch) => {
					const items = await requestBatch(batch, state.attempts, save, key);
					for (const item of items) {
						const reason = validate(batch.task, item);
						const candidate = reason ? null : identify(batch.task, item as Pair);
						const failure = candidate ? duplicate(candidate) : reason;
						if (failure) state.rejected[failure] = (state.rejected[failure] ?? 0) + 1;
						else if (candidate) state.rows.push(candidate);
					}
					save();
				}),
			);
			for (const result of outcomes) if (result.status === 'rejected') throw result.reason;
		}
	}
}

export async function runPilot(dir: string, action: string, key?: string) {
	if (!['status', 'generate', 'review'].includes(action))
		throw new Error('Choose status, generate or review.');
	const file = join(dir, 'state.json');
	const lock = join(dir, 'lock');
	mkdirSync(dir, { recursive: true, mode: 0o700 });
	writeFileSync(lock, String(process.pid), { flag: 'wx', mode: 0o600 });
	try {
		if (
			!existsSync(file) &&
			['state.json.tmp', 'pending.jsonl', 'approved.jsonl', 'summary.json'].some((name) =>
				existsSync(join(dir, name)),
			)
		) {
			throw new Error('Missing pilot ledger. Refusing to reset spending.');
		}
		const state: State = existsSync(file)
			? JSON.parse(readFileSync(file, 'utf8'))
			: {
					teacher,
					attempts: [],
					rows: [],
					reviews: {},
					rejected: {},
				};
		const duplicate = verifyState(state);
		const save = () => writeAtomic(file, JSON.stringify(state));
		if (action === 'review') {
			const pending = state.rows.filter(({ id }) => !state.reviews[id]);
			if (readFileSync(join(dir, 'pending.jsonl'), 'utf8') !== jsonLines(pending))
				throw new Error('Review queue changed. Run status to restore it.');
			const decisions = parseReview(
				pending,
				JSON.parse(readFileSync(join(dir, 'verdicts.json'), 'utf8')),
			);
			Object.assign(state.reviews, decisions);
		}
		save();
		try {
			if (action === 'generate' && nextBatches(state).length) {
				if (!key?.trim()) throw new Error('Set DEEPINFRA_API_KEY before generation.');
				await generate(state, save, key, duplicate);
			}
		} finally {
			writeAtomic(
				join(dir, 'pending.jsonl'),
				jsonLines(state.rows.filter(({ id }) => !state.reviews[id])),
			);
			writeAtomic(
				join(dir, 'approved.jsonl'),
				jsonLines(state.rows.filter(({ id }) => state.reviews[id] === 'approve')),
			);
			writeAtomic(join(dir, 'summary.json'), `${JSON.stringify(summary(state), null, 2)}\n`);
		}
		return summary(state);
	} finally {
		unlinkSync(lock);
	}
}
