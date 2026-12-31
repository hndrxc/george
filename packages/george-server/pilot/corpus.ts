import { existsSync, mkdirSync, readFileSync, unlinkSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { createDiversityIndex } from './diversity.ts';
import { createDeduplicator } from './duplicates.ts';
import { decide, requestChecks } from './grade.ts';
import {
	type Billing,
	billing,
	createLedger,
	expandLedger,
	models,
	type Role,
	recordChecks,
	transaction,
} from './ledger.ts';
import { identify, writeAtomic } from './pipeline.ts';
import { requestBatch, teachers } from './teacher.ts';
import { type Batch, mix, type Pair, type Row, type Style, type Task } from './types.ts';
import { generationIssue, validate } from './validate.ts';

const tasks = Object.keys(mix) as Task[];
const totalWeight = Object.values(mix).reduce((sum, weight) => sum + weight, 0);
const generation: Record<Task, { role: 'teacher' | 'rewriter'; size: number }> = {
	clean: { role: 'teacher', size: 12 },
	grammar: { role: 'teacher', size: 10 },
	wrongWord: { role: 'teacher', size: 10 },
	protected: { role: 'teacher', size: 8 },
	formal: { role: 'rewriter', size: 8 },
	friendlier: { role: 'rewriter', size: 6 },
	shorter: { role: 'rewriter', size: 8 },
	clearer: { role: 'rewriter', size: 8 },
};
const styles: Record<Task, Style[]> = {
	clean: [
		'chat',
		'fragment',
		'email',
		'technical',
		'dialect',
		'chat',
		'facts',
		'technical',
		'dialect',
		'email',
	],
	grammar: ['chat', 'technical', 'email', 'dialect', 'chat', 'email'],
	wrongWord: ['email', 'chat', 'dialect', 'technical'],
	protected: ['facts', 'technical', 'facts', 'chat', 'dialect'],
	formal: ['email', 'technical', 'dialect', 'email'],
	friendlier: ['chat', 'email', 'technical', 'dialect', 'email'],
	shorter: ['email', 'chat', 'technical', 'facts'],
	clearer: ['technical', 'email', 'facts', 'dialect', 'chat'],
};

function remaining(db: DatabaseSync, target: number) {
	const left = { ...mix };
	for (const task of tasks) left[task] = Math.round((target * mix[task]) / totalWeight);
	for (const row of db
		.prepare(
			"SELECT task, count(*) AS n FROM pairs WHERE verdict IS NULL OR verdict = 'approve' GROUP BY task",
		)
		.iterate()) {
		left[row.task as Task] -= Number(row.n);
	}
	if (Object.values(left).some((n) => n < 0)) throw new Error('Corpus quota exceeded.');
	return left;
}

function nextBatches(db: DatabaseSync, target: number) {
	const batches: Record<'teacher' | 'rewriter', Batch[]> = { teacher: [], rewriter: [] };
	const left = remaining(db, target);
	const seeds = db.prepare(`SELECT style, max(seed + count) AS next FROM attempts
		WHERE task = ? AND seed IS NOT NULL GROUP BY style`);
	const distribution =
		db.prepare(`SELECT a.style, count(*) AS n FROM pairs p JOIN attempts a ON p.attempt = a.id
		WHERE p.task = ? AND p.verdict = 'approve' GROUP BY a.style`);
	for (const task of tasks) {
		if (!left[task]) continue;
		const { role, size } = generation[task];
		const slots = new Map<Style, { weight: number; count: number; next: number }>();
		for (const style of styles[task]) {
			const slot = slots.get(style);
			if (slot) slot.weight++;
			else slots.set(style, { weight: 1, count: 0, next: 1 });
		}
		for (const row of seeds.iterate(task)) {
			const slot = slots.get(row.style as Style);
			if (slot) slot.next = Number(row.next);
		}
		for (const row of distribution.iterate(task)) {
			const slot = slots.get(row.style as Style);
			if (slot) slot.count = Number(row.n);
		}
		const choices = [...slots.entries()];
		for (let n = left[task]; n > 0; n -= size) {
			const [style, slot] = choices.reduce((a, b) =>
				a[1].count * b[1].weight <= b[1].count * a[1].weight ? a : b,
			);
			const count = Math.min(n, size);
			slot.count += count;
			batches[role].push({ task, count, style, seed: slot.next });
			slot.next += count;
		}
	}
	return batches;
}

function importPilot(root: string, name: 'qwen' | 'deepseek-low') {
	const file = join(root, name === 'qwen' ? '' : name, 'state.json');
	const state = JSON.parse(readFileSync(file, 'utf8'));
	const teacher = teachers[name];
	if (state.teacher !== teacher.model || state.reasoning !== teacher.reasoning)
		throw new Error('Wrong source pilot.');
	const rows: Row[] = state.rows.filter((row: Row) => state.reviews[row.id] === 'approve');
	if (!rows.length) throw new Error('No approved pilot rows.');
	for (const row of rows) {
		if (!Object.hasOwn(mix, row.task) || row.id !== identify(row.task, row).id)
			throw new Error('Invalid source pilot row.');
	}
	return rows;
}

function candidates(db: DatabaseSync, trackOpenings = false) {
	const openings = trackOpenings ? createDiversityIndex() : null;
	const duplicate = createDeduplicator();
	for (const item of db.prepare('SELECT * FROM pairs ORDER BY rowid').iterate()) {
		const row = item as unknown as Row;
		const { task, input, output } = row;
		if (
			!Object.hasOwn(mix, task) ||
			identify(task, row).id !== row.id ||
			validate(task, { input, output }, true) ||
			duplicate(row)
		)
			throw new Error('Invalid or stale corpus row.');
		const first = item.glm && decide(task, JSON.parse(String(item.glm)));
		const verdict =
			first === 'approve' && item.qwen4
				? decide(task, JSON.parse(String(item.qwen4)))
				: first === 'approve'
					? null
					: first;
		if ((item.exclusion ? 'excluded' : verdict) !== item.verdict)
			throw new Error('Invalid corpus review.');
		if (item.verdict === 'approve' || item.verdict === null) openings?.add(row);
	}
	const insert = db.prepare(
		'INSERT INTO pairs(id, task, input, output, source, attempt) VALUES (?, ?, ?, ?, ?, ?)',
	);
	const reject = db.prepare(
		'INSERT INTO rejected VALUES (?, 1) ON CONFLICT(reason) DO UPDATE SET count = count + 1',
	);
	function add(task: Task, item: unknown, source: string, attempt: number | null) {
		const reason =
			validate(task, item, true) ?? (attempt === null ? null : generationIssue(task, item as Pair));
		if (reason) return reject.run(reason);
		const row = identify(task, item as Pair);
		const match = openings?.issue(row) ?? duplicate(row);
		if (match) return reject.run(match);
		insert.run(row.id, task, row.input, row.output, source, attempt);
		openings?.add(row);
	}
	return { add, release: (row: Row) => openings?.remove(row) };
}

function snapshot(db: DatabaseSync, dir: string, budget: Billing) {
	const { afterAttempt, capNano, previousExposureNano, target } = budget;
	const approvals = db
		.prepare("SELECT id, task, input, output FROM pairs WHERE verdict = 'approve' ORDER BY rowid")
		.all();
	const spend = db
		.prepare(`SELECT role, count(*) AS requests, sum(count) AS requested,
		sum(input IS NULL) AS unconfirmed, sum(cost) AS exposureNano,
		sum(CASE WHEN input IS NULL THEN 0 ELSE cost END) AS billedNano
		FROM attempts WHERE id > ? GROUP BY role`)
		.all(afterAttempt);
	const exposureUSD = spend.reduce((sum, r) => sum + Number(r.exposureNano), 0) / 1e9;
	const billedUSD = spend.reduce((sum, r) => sum + Number(r.billedNano), 0) / 1e9;
	const added = Number(
		db
			.prepare("SELECT count(*) AS n FROM pairs WHERE verdict = 'approve' AND attempt > ?")
			.get(afterAttempt)?.n,
	);
	const summary = {
		target,
		approved: approvals.length,
		approvedByTask: Object.fromEntries(
			db
				.prepare("SELECT task, count(*) AS n FROM pairs WHERE verdict = 'approve' GROUP BY task")
				.all()
				.map((r) => [r.task, r.n]),
		),
		remaining: remaining(db, target),
		verdicts: Object.fromEntries(
			db
				.prepare('SELECT verdict, count(*) AS n FROM pairs GROUP BY verdict')
				.all()
				.map((r) => [r.verdict ?? 'pending', r.n]),
		),
		rejected: Object.fromEntries(
			db
				.prepare('SELECT * FROM rejected')
				.all()
				.map((r) => [r.reason, r.count]),
		),
		added,
		previousExposureUSD: previousExposureNano / 1e9,
		capUSD: capNano / 1e9,
		billedUSD,
		exposureUSD,
		exposurePerNewApprovalUSD: added ? exposureUSD / added : null,
		unconfirmed: spend.reduce((sum, r) => sum + Number(r.unconfirmed), 0),
		spend,
	};
	writeAtomic(
		join(dir, 'approved.jsonl'),
		approvals.map((row) => `${JSON.stringify(row)}\n`).join(''),
	);
	writeAtomic(join(dir, 'summary.json'), `${JSON.stringify(summary, null, 2)}\n`);
	return summary;
}

async function build(
	db: DatabaseSync,
	key: string,
	budget: Billing,
	pool: ReturnType<typeof candidates>,
	log?: (line: string) => void,
) {
	const { target } = budget;
	async function dispatch<T>(role: Role, queue: T[], send: (item: T) => Promise<void>) {
		if (!queue.length) return;
		let next = 0;
		let stopped = false;
		const workers = Math.min(queue.length, 64, Math.max(1, Math.floor(budget.available(role) / 2)));
		log?.(`${role}: ${queue.length} ${queue.length === 1 ? 'batch' : 'batches'}`);
		const outcomes = await Promise.allSettled(
			Array.from({ length: workers }, async () => {
				while (!stopped && next < queue.length) {
					try {
						await send(queue[next++]);
					} catch (error) {
						stopped = true;
						throw error;
					}
				}
			}),
		);
		for (const outcome of outcomes) if (outcome.status === 'rejected') throw outcome.reason;
	}
	const pending = db.prepare(`SELECT id, task, input, output FROM pairs WHERE verdict IS NULL
		AND (glm IS NOT NULL) = ? ORDER BY task, rowid`);
	let stalls = 0;
	let last = -1;
	for (;;) {
		for (const role of ['glm', 'qwen4'] as const) {
			const batches: Row[][] = [];
			for (const item of pending.iterate(Number(role === 'qwen4'))) {
				const row = item as unknown as Row;
				const batch = batches.at(-1);
				if (!batch || batch.length === 8 || batch[0].task !== row.task) batches.push([row]);
				else batch.push(row);
			}
			await dispatch(role, batches, async (rows) => {
				const checks = await requestChecks(role, rows, budget.account(role), key);
				recordChecks(db, role, rows, checks, pool.release);
			});
		}
		const approved = Number(
			db.prepare("SELECT count(*) AS n FROM pairs WHERE verdict = 'approve'").get()?.n,
		);
		log?.(`${approved}/${target} approved`);
		if (approved === target) return;
		stalls = approved === last ? stalls + 1 : 0;
		if (stalls === 5) throw new Error('No new approvals in five rounds. Inspect rejections.');
		last = approved;
		const batches = nextBatches(db, target);
		for (const role of ['teacher', 'rewriter'] as const) {
			await dispatch(role, batches[role], async (batch) => {
				const account = budget.account(role, batch);
				const items = await requestBatch(batch, account, models[role], key);
				transaction(db, () => {
					for (const item of items)
						pool.add(batch.task, item, `deepseek-${models[role].reasoning}`, account.id);
				});
			});
		}
	}
}

export function auditCorpus(root: string) {
	const db = new DatabaseSync(join(root, 'corpus', 'ledger.sqlite'), { readOnly: true });
	try {
		const openings = createDiversityIndex();
		const flags: Record<string, { count: number; examples: string[] }> = {};
		let approved = 0;
		const rows = db.prepare(
			"SELECT id, task, input, output FROM pairs WHERE verdict = 'approve' ORDER BY rowid",
		);
		for (const item of rows.iterate()) {
			const row = item as unknown as Row;
			openings.add(row);
			approved++;
			const reason = generationIssue(row.task, row);
			if (!reason) continue;
			flags[reason] ??= { count: 0, examples: [] };
			const group = flags[reason];
			group.count++;
			if (group.examples.length < 5) group.examples.push(row.id);
		}
		return { approved, flags, openings: openings.report() };
	} finally {
		db.close();
	}
}

export async function runCorpus(
	root: string,
	action: string,
	key?: string,
	log?: (line: string) => void,
) {
	if (!['init', 'expand', 'build', 'status', 'exclude'].includes(action))
		throw new Error('Choose corpus init, expand, build, status or exclude.');
	const dir = join(root, 'corpus');
	const file = join(dir, 'ledger.sqlite');
	const lock = join(dir, 'lock');
	const sources =
		action === 'init'
			? { qwen: importPilot(root, 'qwen'), deepseek: importPilot(root, 'deepseek-low') }
			: null;
	if (sources) mkdirSync(dir, { mode: 0o700 });
	else if (!existsSync(file)) throw new Error('Missing corpus ledger. Restore it before resuming.');
	writeFileSync(lock, String(process.pid), { flag: 'wx', mode: 0o600 });
	try {
		const db = new DatabaseSync(file);
		try {
			db.exec('PRAGMA journal_mode = WAL; PRAGMA synchronous = FULL');
			if (sources)
				transaction(db, () => {
					createLedger(db);
					const { add } = candidates(db);
					for (const [source, rows] of Object.entries(sources)) {
						for (const { task, input, output } of rows)
							add(task, { input, output }, `pilot-${source}`, null);
					}
				});
			let budget = billing(db);
			const pool = candidates(db, action === 'build');
			const left = remaining(db, budget.target);
			if (action === 'expand') {
				if (Object.values(left).some(Boolean))
					throw new Error('Complete the current quotas before expanding.');
				expandLedger(db);
				budget = billing(db);
			}
			if (action === 'exclude') {
				const name = budget.afterAttempt ? `exclusions-${budget.target}.json` : 'exclusions.json';
				const exclusions = JSON.parse(readFileSync(join(dir, name), 'utf8'));
				const reject = db.prepare(
					"UPDATE pairs SET verdict = 'excluded', exclusion = ? WHERE id = ? AND verdict = 'approve' AND (? = 0 OR attempt > ?)",
				);
				transaction(db, () => {
					for (const [id, reason] of Object.entries(exclusions)) {
						if (
							typeof reason !== 'string' ||
							!reason.trim() ||
							reject.run(reason, id, budget.afterAttempt, budget.afterAttempt).changes !== 1
						)
							throw new Error('Expected an approved ID and a rejection reason.');
					}
				});
			}
			if (action === 'build') {
				if (!key?.trim()) throw new Error('Set DEEPINFRA_API_KEY before building.');
				try {
					await build(db, key, budget, pool, log);
				} catch (error) {
					snapshot(db, dir, budget);
					throw error;
				}
			}
			return snapshot(db, dir, budget);
		} finally {
			db.close();
		}
	} finally {
		unlinkSync(lock);
	}
}
