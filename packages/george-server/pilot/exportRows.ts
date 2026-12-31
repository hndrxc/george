import type { DatabaseSync } from 'node:sqlite';
import { rewriteTones } from '../src/rewrite.ts';
import { createDeduplicator } from './duplicates.ts';
import { approvedCheck } from './grade.ts';
import { identify } from './pipeline.ts';
import { teachers } from './teacher.ts';
import { mix, type Row, type Style, type Task } from './types.ts';
import { validate } from './validate.ts';

export type ExportRow = Row & {
	provenance: {
		source: string;
		model: string;
		reasoning: string | null;
		attempt: number | null;
		style: string | null;
		seed: number | null;
	};
};

const styles: Record<Style, true> = {
	email: true,
	chat: true,
	fragment: true,
	technical: true,
	dialect: true,
	facts: true,
};

export function approvedRows(db: DatabaseSync): ExportRow[] {
	if (db.prepare('SELECT 1 FROM pairs WHERE verdict IS NULL LIMIT 1').get())
		throw new Error('Corpus ledger has pending pairs.');
	const duplicate = createDeduplicator();
	const rows: ExportRow[] = [];
	for (const item of db
		.prepare(
			`SELECT p.id, p.task, p.input, p.output, p.source, p.attempt,
				p.glm, p.qwen4, p.exclusion,
				a.role, a.model, a.task AS attempt_task,
				a.style, a.seed, a.input AS attempt_input, a.output AS attempt_output,
				a.error AS attempt_error
			FROM pairs p LEFT JOIN attempts a ON a.id = p.attempt
			WHERE p.verdict = 'approve' ORDER BY p.id`,
		)
		.iterate()) {
		const taskText = item.task;
		if (typeof taskText !== 'string' || !Object.hasOwn(mix, taskText))
			throw new Error('Invalid approved corpus row.');
		const task = taskText as Task;
		const input = item.input as string;
		const output = item.output as string;
		const row = identify(task, { input, output });
		if (item.exclusion !== null || row.id !== item.id || validate(task, { input, output }, true))
			throw new Error(`Invalid approved corpus row: ${item.id}.`);
		const glm = item.glm;
		const qwen4 = item.qwen4;
		if (
			typeof glm !== 'string' ||
			typeof qwen4 !== 'string' ||
			!approvedCheck(task, glm) ||
			!approvedCheck(task, qwen4)
		)
			throw new Error('Approved corpus row lacks valid reviews.');
		if (duplicate(row))
			throw new Error(`Approved corpus row ${row.id} is a benchmark or duplicate.`);
		const { source, attempt, style, seed } = item;
		let provenance: ExportRow['provenance'];
		if (source === 'pilot-qwen' || source === 'pilot-deepseek') {
			const teacher = source === 'pilot-qwen' ? teachers.qwen : teachers['deepseek-low'];
			if (attempt !== null) throw new Error('Invalid approved corpus row.');
			provenance = {
				source,
				model: teacher.model,
				reasoning: teacher.reasoning ?? null,
				attempt: null,
				style: null,
				seed: null,
			};
		} else if (source === 'deepseek-low' || source === 'deepseek-none') {
			const teacher = teachers[source];
			const role =
				source === 'deepseek-low'
					? 'teacher'
					: task === 'clean'
						? 'clean'
						: rewriteTones.some((tone) => tone === task)
							? 'rewriter'
							: null;
			if (
				typeof attempt !== 'number' ||
				!role ||
				item.role !== role ||
				item.model !== teacher.model ||
				item.attempt_task !== task ||
				typeof style !== 'string' ||
				!Object.hasOwn(styles, style) ||
				typeof seed !== 'number' ||
				!Number.isSafeInteger(seed) ||
				seed < 1 ||
				item.attempt_error !== null ||
				item.attempt_input === null ||
				item.attempt_output === null
			)
				throw new Error(`Invalid generation attempt for ${row.id}.`);
			provenance = {
				source,
				model: teacher.model,
				reasoning: teacher.reasoning ?? null,
				attempt,
				style,
				seed,
			};
		} else {
			throw new Error('Invalid approved corpus row.');
		}
		rows.push({ ...row, provenance });
	}
	return rows;
}
