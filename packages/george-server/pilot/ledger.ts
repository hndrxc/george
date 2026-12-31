import type { DatabaseSync } from 'node:sqlite';
import { type Check, decide, reviewers } from './grade.ts';
import { type Account, exposure, reserveNano, teachers } from './teacher.ts';
import type { Batch, Row, Task } from './types.ts';

export const models = { teacher: teachers['deepseek-low'], ...reviewers };
export type Role = keyof typeof models;
export const capNano = 2_000_000_000;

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
	available(role: Role): number;
	account(role: Role, batch?: Batch): Account & { id: number };
};

export function billing(db: DatabaseSync): Billing {
	const insert = db.prepare(`INSERT INTO attempts(role, model, task, count, style, seed, cost)
		VALUES (?, ?, ?, ?, ?, ?, ?)`);
	const update = db.prepare(`UPDATE attempts SET cost = ?, input = ?, output = ?, error = ?
		WHERE id = ? AND role = ? AND input IS NULL AND error IS NULL`);
	let total = 0;
	for (const a of db
		.prepare('SELECT role, model, cost, input, output, task, count FROM attempts')
		.iterate()) {
		const teacher = models[a.role as Role];
		if (!teacher || teacher.model !== a.model) throw new Error('Wrong corpus model.');
		const usage =
			a.input === null
				? undefined
				: { input: Number(a.input), output: Number(a.output), costNano: Number(a.cost) };
		const amount = exposure([{ task: a.task as Task, count: Number(a.count), usage }], teacher);
		if (amount !== a.cost) throw new Error('Invalid corpus reservation.');
		total += amount;
	}
	if (total > capNano) throw new Error('Corpus spending exceeds the cap.');
	return {
		available(role: Role) {
			return Math.floor((capNano - total) / reserveNano(models[role]));
		},
		account(role, batch) {
			const model = models[role];
			const reserve = reserveNano(model);
			return {
				id: 0,
				reserve({ task, count }) {
					if (total + reserve > capNano) throw new Error('Corpus spending limit reached.');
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

export function recordChecks(
	db: DatabaseSync,
	role: 'glm' | 'qwen4',
	rows: Row[],
	checks: Check[],
) {
	const update = db.prepare(`UPDATE pairs SET ${role} = ?, verdict = ?
		WHERE id = ? AND verdict IS NULL AND ${role} IS NULL ${role === 'qwen4' ? 'AND glm IS NOT NULL' : ''}`);
	transaction(db, () => {
		for (const [i, row] of rows.entries()) {
			const verdict = decide(row.task, checks[i]);
			const final = role === 'glm' && verdict === 'approve' ? null : verdict;
			if (update.run(JSON.stringify(checks[i]), final, row.id).changes !== 1)
				throw new Error('Unexpected corpus review order.');
		}
	});
}
