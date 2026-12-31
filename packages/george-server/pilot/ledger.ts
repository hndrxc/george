import type { DatabaseSync } from 'node:sqlite';
import { type Check, decide, reviewers } from './grade.ts';
import { type Account, exposure, reserveNano, teachers } from './teacher.ts';
import type { Batch, Row, Task } from './types.ts';

export const models = {
	teacher: teachers['deepseek-low'],
	rewriter: teachers['deepseek-none'],
	...reviewers,
};
export type Role = keyof typeof models;
export const capNano = 2_000_000_000;
const expandedCapNano = 4_000_000_000;

export function transaction(db: DatabaseSync, work: () => void) {
	db.exec('BEGIN IMMEDIATE');
	try {
		work();
		db.exec('COMMIT');
	} catch (error) {
		db.exec('ROLLBACK');
		throw error;
	}
}

export function createLedger(db: DatabaseSync) {
	db.exec(`
		CREATE TABLE attempts (
			id INTEGER PRIMARY KEY, role TEXT NOT NULL, model TEXT NOT NULL,
			task TEXT NOT NULL, count INTEGER NOT NULL, style TEXT, seed INTEGER,
			cost INTEGER NOT NULL CHECK (cost >= 0), input INTEGER, output INTEGER, error TEXT,
			CHECK ((input IS NULL) = (output IS NULL))
		) STRICT;
		CREATE TABLE pairs (
			id TEXT PRIMARY KEY, task TEXT NOT NULL, input TEXT NOT NULL, output TEXT NOT NULL,
			source TEXT NOT NULL, attempt INTEGER REFERENCES attempts,
			glm TEXT, qwen4 TEXT, verdict TEXT, exclusion TEXT,
			CHECK (verdict IS NOT 'approve' OR (glm IS NOT NULL AND qwen4 IS NOT NULL))
		) STRICT;
		CREATE TABLE rejected (reason TEXT PRIMARY KEY, count INTEGER NOT NULL) STRICT;
		PRAGMA user_version = 1;
	`);
}

export type Billing = {
	readonly target: number;
	readonly capNano: number;
	readonly afterAttempt: number;
	readonly previousExposureNano: number;
	available(role: Role): number;
	account(role: Role, batch?: Batch): Account & { id: number };
};

type Stage = {
	version: number;
	target: number;
	capNano: number;
	afterAttempt: number;
	previousExposureNano: number;
};

function readStage(db: DatabaseSync): Stage {
	const version = Number(db.prepare('PRAGMA user_version').get()?.user_version ?? 0);
	const expansion = db
		.prepare("SELECT sql AS sql FROM sqlite_master WHERE type = 'table' AND name = 'expansion'")
		.get()?.sql;
	if (version === 1) {
		if (expansion !== undefined) throw new Error('Invalid corpus expansion.');
		return { version, target: 5000, capNano, afterAttempt: 0, previousExposureNano: 0 };
	}
	if (version !== 2) throw new Error('Invalid corpus ledger version.');
	if (typeof expansion !== 'string' || !expansion.toUpperCase().includes('STRICT'))
		throw new Error('Invalid corpus expansion.');
	const columns = db.prepare('PRAGMA table_info(expansion)').all();
	if (
		columns.map((column) => `${column.name}:${column.type}`).join(',') !==
		'id:INTEGER,after_attempt:INTEGER,previous_exposure_nano:INTEGER'
	)
		throw new Error('Invalid corpus expansion.');
	const rows = db.prepare('SELECT id, after_attempt, previous_exposure_nano FROM expansion').all();
	const row = rows.at(0);
	if (rows.length !== 1 || !row || Number(row.id) !== 1)
		throw new Error('Invalid corpus expansion.');
	const afterAttempt = Number(row.after_attempt);
	const previousExposureNano = Number(row.previous_exposure_nano);
	if (
		!Number.isSafeInteger(afterAttempt) ||
		afterAttempt < 0 ||
		!Number.isSafeInteger(previousExposureNano) ||
		previousExposureNano < 0 ||
		previousExposureNano > capNano ||
		(afterAttempt === 0) !== (previousExposureNano === 0)
	)
		throw new Error('Invalid corpus expansion.');
	return {
		version,
		target: 15000,
		capNano: expandedCapNano,
		afterAttempt,
		previousExposureNano,
	};
}

function attemptTotals(db: DatabaseSync, afterAttempt: number) {
	let previous = 0;
	let current = 0;
	let maxId = 0;
	let boundary = afterAttempt === 0;
	for (const a of db
		.prepare('SELECT id, role, model, cost, input, output, task, count FROM attempts ORDER BY id')
		.iterate()) {
		const id = Number(a.id);
		if (!Number.isSafeInteger(id) || id < 1) throw new Error('Invalid corpus reservation.');
		const teacher = models[a.role as Role];
		if (!teacher || teacher.model !== a.model) throw new Error('Wrong corpus model.');
		const usage =
			a.input === null
				? undefined
				: { input: Number(a.input), output: Number(a.output), costNano: Number(a.cost) };
		const amount = exposure([{ task: a.task as Task, count: Number(a.count), usage }], teacher);
		if (amount !== a.cost) throw new Error('Invalid corpus reservation.');
		if (id <= afterAttempt) previous += amount;
		else current += amount;
		if (id === afterAttempt) boundary = true;
		maxId = id;
	}
	return { previous, current, maxId, boundary };
}

export function billing(db: DatabaseSync): Billing {
	const stage = readStage(db);
	const totals = attemptTotals(db, stage.afterAttempt);
	if (
		totals.previous !== stage.previousExposureNano ||
		totals.previous > capNano ||
		stage.afterAttempt > totals.maxId ||
		!totals.boundary
	)
		throw new Error('Inconsistent corpus expansion.');
	if (totals.current > stage.capNano) throw new Error('Corpus spending exceeds the cap.');
	const version = db.prepare('PRAGMA user_version');
	const insert = db.prepare(`INSERT INTO attempts(role, model, task, count, style, seed, cost)
		VALUES (?, ?, ?, ?, ?, ?, ?)`);
	const update = db.prepare(`UPDATE attempts SET cost = ?, input = ?, output = ?, error = ?
		WHERE id = ? AND role = ? AND input IS NULL AND error IS NULL`);
	let total = totals.current;
	return {
		target: stage.target,
		capNano: stage.capNano,
		afterAttempt: stage.afterAttempt,
		previousExposureNano: stage.previousExposureNano,
		available(role: Role) {
			return Math.floor((stage.capNano - total) / reserveNano(models[role]));
		},
		account(role, batch) {
			const model = models[role];
			const reserve = reserveNano(model);
			return {
				id: 0,
				reserve({ task, count }) {
					if (version.get()?.user_version !== stage.version)
						throw new Error('Corpus ledger changed during billing.');
					if (total + reserve > stage.capNano) throw new Error('Corpus spending limit reached.');
					const result = insert.run(
						role,
						model.model,
						task,
						count,
						batch?.style ?? null,
						batch?.seed ?? null,
						reserve,
					);
					total += reserve;
					this.id = Number(result.lastInsertRowid);
					return this.id;
				},
				settle(id, usage, error) {
					if (version.get()?.user_version !== stage.version)
						throw new Error('Corpus ledger changed during billing.');
					if (id <= stage.afterAttempt) throw new Error('Missing or settled corpus reservation.');
					const cost = usage?.costNano ?? reserve;
					const result = update.run(
						cost,
						usage?.input ?? null,
						usage?.output ?? null,
						error ?? null,
						id,
						role,
					);
					if (result.changes !== 1) throw new Error('Missing or settled corpus reservation.');
					total += cost - reserve;
				},
			};
		},
	};
}

export function expandLedger(db: DatabaseSync): void {
	transaction(db, () => {
		if (readStage(db).version !== 1) throw new Error('Corpus expansion requires ledger version 1.');
		const approved = Number(
			db.prepare("SELECT count(*) AS n FROM pairs WHERE verdict = 'approve'").get()?.n ?? 0,
		);
		const pending = Number(
			db.prepare('SELECT count(*) AS n FROM pairs WHERE verdict IS NULL').get()?.n ?? 0,
		);
		if (approved !== 5000 || pending !== 0)
			throw new Error('Corpus expansion requires 5000 approved pairs and no pending pairs.');
		const totals = attemptTotals(db, 0);
		if (totals.current > capNano) throw new Error('Corpus spending exceeds the cap.');
		db.exec(`
			CREATE TABLE expansion (
				id INTEGER PRIMARY KEY CHECK (id = 1),
				after_attempt INTEGER NOT NULL CHECK (after_attempt >= 0),
				previous_exposure_nano INTEGER NOT NULL CHECK (previous_exposure_nano >= 0)
			) STRICT;
		`);
		db.prepare(
			'INSERT INTO expansion(id, after_attempt, previous_exposure_nano) VALUES (1, ?, ?)',
		).run(totals.maxId, totals.current);
		db.exec('PRAGMA user_version = 2');
	});
}

export function recordChecks(
	db: DatabaseSync,
	role: 'glm' | 'qwen4',
	rows: Row[],
	checks: Check[],
	onRejected: (row: Row) => void,
) {
	const update = db.prepare(`UPDATE pairs SET ${role} = ?, verdict = ?
		WHERE id = ? AND verdict IS NULL AND ${role} IS NULL ${role === 'qwen4' ? 'AND glm IS NOT NULL' : ''}`);
	transaction(db, () => {
		for (const [i, row] of rows.entries()) {
			const verdict = decide(row.task, checks[i]);
			const final = role === 'glm' && verdict === 'approve' ? null : verdict;
			if (update.run(JSON.stringify(checks[i]), final, row.id).changes !== 1)
				throw new Error('Unexpected corpus review order.');
			if (verdict !== 'approve') onRejected(row);
		}
	});
}
