import type { DatabaseSync } from 'node:sqlite';
import { type Check, decide, reviewers } from './grade.ts';
import { type Account, exposure, reserveNano, teachers } from './teacher.ts';
import type { Batch, Row, Task } from './types.ts';

export const models = {
	teacher: teachers['deepseek-low'],
	rewriter: teachers['deepseek-none'],
	clean: teachers['deepseek-none'],
	...reviewers,
};
export type Role = keyof typeof models;
export const capNano = 2_000_000_000;
const expandedCapNano = 4_000_000_000;
const scaledCapNano = 12_000_000_000;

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
	past: { afterAttempt: number; previousExposureNano: number; capNano: number }[];
};

function readBoundary(db: DatabaseSync, table: string, message: string) {
	const sql = db
		.prepare("SELECT sql AS sql FROM sqlite_master WHERE type = 'table' AND name = ?")
		.get(table)?.sql;
	if (typeof sql !== 'string' || !sql.toUpperCase().includes('STRICT')) throw new Error(message);
	const columns = db.prepare(`PRAGMA table_info(${table})`).all();
	if (
		columns.map((column) => `${column.name}:${column.type}`).join(',') !==
		'id:INTEGER,after_attempt:INTEGER,previous_exposure_nano:INTEGER'
	)
		throw new Error(message);
	const rows = db.prepare(`SELECT id, after_attempt, previous_exposure_nano FROM ${table}`).all();
	const row = rows.at(0);
	if (rows.length !== 1 || !row || Number(row.id) !== 1) throw new Error(message);
	const afterAttempt = Number(row.after_attempt);
	const previousExposureNano = Number(row.previous_exposure_nano);
	if (
		!Number.isSafeInteger(afterAttempt) ||
		afterAttempt < 0 ||
		!Number.isSafeInteger(previousExposureNano) ||
		previousExposureNano < 0
	)
		throw new Error(message);
	return { afterAttempt, previousExposureNano };
}

function readStage(db: DatabaseSync): Stage {
	const version = Number(db.prepare('PRAGMA user_version').get()?.user_version ?? 0);
	const expansionSql = db
		.prepare("SELECT sql AS sql FROM sqlite_master WHERE type = 'table' AND name = 'expansion'")
		.get()?.sql;
	const scaleSql = db
		.prepare("SELECT sql AS sql FROM sqlite_master WHERE type = 'table' AND name = 'scale'")
		.get()?.sql;
	if (version === 1) {
		if (expansionSql !== undefined || scaleSql !== undefined)
			throw new Error('Invalid corpus expansion.');
		return {
			version,
			target: 5000,
			capNano,
			afterAttempt: 0,
			previousExposureNano: 0,
			past: [],
		};
	}
	if (version === 2) {
		if (scaleSql !== undefined) throw new Error('Invalid corpus ledger version.');
		const past = readBoundary(db, 'expansion', 'Invalid corpus expansion.');
		if (
			past.previousExposureNano > capNano ||
			(past.afterAttempt === 0) !== (past.previousExposureNano === 0)
		)
			throw new Error('Invalid corpus expansion.');
		return {
			version,
			target: 15000,
			capNano: expandedCapNano,
			afterAttempt: past.afterAttempt,
			previousExposureNano: past.previousExposureNano,
			past: [{ ...past, capNano }],
		};
	}
	if (version !== 3) throw new Error('Invalid corpus ledger version.');
	const first = readBoundary(db, 'expansion', 'Invalid corpus expansion.');
	if (
		first.previousExposureNano > capNano ||
		(first.afterAttempt === 0) !== (first.previousExposureNano === 0)
	)
		throw new Error('Invalid corpus expansion.');
	const second = readBoundary(db, 'scale', 'Invalid corpus ledger version.');
	if (
		second.afterAttempt < first.afterAttempt ||
		second.previousExposureNano < first.previousExposureNano ||
		second.previousExposureNano > capNano + expandedCapNano ||
		(second.afterAttempt === 0) !== (second.previousExposureNano === 0)
	)
		throw new Error('Invalid corpus ledger version.');
	return {
		version,
		target: 45000,
		capNano: scaledCapNano,
		afterAttempt: second.afterAttempt,
		previousExposureNano: second.previousExposureNano,
		past: [
			{ ...first, capNano },
			{ ...second, capNano: expandedCapNano },
		],
	};
}

function attemptTotals(db: DatabaseSync, bounds: readonly number[], allowClean = false) {
	const segments = new Array<number>(bounds.length + 1).fill(0);
	const seen = bounds.map((bound) => bound === 0);
	let maxId = 0;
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
		const found = bounds.findIndex((bound) => id <= bound);
		const segment = found === -1 ? bounds.length : found;
		if (a.role === 'clean' && (!allowClean || segment !== bounds.length || a.task !== 'clean'))
			throw new Error('Invalid corpus reservation.');
		segments[segment] += amount;
		bounds.forEach((bound, index) => {
			if (id === bound) seen[index] = true;
		});
		maxId = id;
	}
	return { segments, maxId, boundary: seen.every(Boolean) };
}

export function billing(db: DatabaseSync): Billing {
	const stage = readStage(db);
	const totals = attemptTotals(
		db,
		stage.past.map((past) => past.afterAttempt),
		stage.version === 3,
	);
	let previous = 0;
	for (const [index, past] of stage.past.entries()) {
		const segment = totals.segments[index];
		if (segment > past.capNano) throw new Error('Corpus spending exceeds the cap.');
		previous += segment;
		if (previous !== past.previousExposureNano) throw new Error('Inconsistent corpus expansion.');
	}
	if (
		previous !== stage.previousExposureNano ||
		stage.afterAttempt > totals.maxId ||
		!totals.boundary
	)
		throw new Error('Inconsistent corpus expansion.');
	const current = totals.segments.at(-1) ?? 0;
	if (current > stage.capNano) throw new Error('Corpus spending exceeds the cap.');
	const version = db.prepare('PRAGMA user_version');
	const insert = db.prepare(`INSERT INTO attempts(role, model, task, count, style, seed, cost)
		VALUES (?, ?, ?, ?, ?, ?, ?)`);
	const update = db.prepare(`UPDATE attempts SET cost = ?, input = ?, output = ?, error = ?
		WHERE id = ? AND role = ? AND input IS NULL AND error IS NULL`);
	let total = current;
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
					if (role === 'clean' && (stage.version !== 3 || task !== 'clean'))
						throw new Error('Corpus clean generation is limited to version 3 clean pairs.');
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
		const totals = attemptTotals(db, []);
		const current = totals.segments[0] ?? 0;
		if (current > capNano) throw new Error('Corpus spending exceeds the cap.');
		db.exec(`
			CREATE TABLE expansion (
				id INTEGER PRIMARY KEY CHECK (id = 1),
				after_attempt INTEGER NOT NULL CHECK (after_attempt >= 0),
				previous_exposure_nano INTEGER NOT NULL CHECK (previous_exposure_nano >= 0)
			) STRICT;
		`);
		db.prepare(
			'INSERT INTO expansion(id, after_attempt, previous_exposure_nano) VALUES (1, ?, ?)',
		).run(totals.maxId, current);
		db.exec('PRAGMA user_version = 2');
	});
}

export function scaleLedger(db: DatabaseSync, exclusions: ReadonlyMap<string, string>): void {
	transaction(db, () => {
		const stage = readStage(db);
		if (stage.version !== 2) throw new Error('Corpus scaling requires ledger version 2.');
		const approved = Number(
			db.prepare("SELECT count(*) AS n FROM pairs WHERE verdict = 'approve'").get()?.n ?? 0,
		);
		const pending = Number(
			db.prepare('SELECT count(*) AS n FROM pairs WHERE verdict IS NULL').get()?.n ?? 0,
		);
		if (approved !== 15000 || pending !== 0)
			throw new Error('Corpus scaling requires 15000 approved pairs and no pending pairs.');
		for (const [id, reason] of exclusions) {
			if (typeof id !== 'string' || !id || typeof reason !== 'string' || !reason.trim())
				throw new Error('Expected an approved ID and a rejection reason.');
		}
		const totals = attemptTotals(db, [stage.afterAttempt]);
		const first = totals.segments[0] ?? 0;
		const second = totals.segments[1] ?? 0;
		if (
			first !== stage.previousExposureNano ||
			first > capNano ||
			second > expandedCapNano ||
			stage.afterAttempt > totals.maxId ||
			!totals.boundary
		)
			throw new Error('Inconsistent corpus expansion.');
		const reject = db.prepare(
			"UPDATE pairs SET verdict = 'excluded', exclusion = ? WHERE id = ? AND verdict = 'approve'",
		);
		for (const [id, reason] of exclusions) {
			if (reject.run(reason, id).changes !== 1)
				throw new Error('Expected an approved ID and a rejection reason.');
		}
		db.exec(`
			CREATE TABLE scale (
				id INTEGER PRIMARY KEY CHECK (id = 1),
				after_attempt INTEGER NOT NULL CHECK (after_attempt >= 0),
				previous_exposure_nano INTEGER NOT NULL CHECK (previous_exposure_nano >= 0)
			) STRICT;
		`);
		db.prepare('INSERT INTO scale(id, after_attempt, previous_exposure_nano) VALUES (1, ?, ?)').run(
			totals.maxId,
			first + second,
		);
		db.exec('PRAGMA user_version = 3');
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
