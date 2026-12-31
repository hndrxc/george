import { createHash } from 'node:crypto';
import {
	closeSync,
	createReadStream,
	existsSync,
	fsyncSync,
	mkdirSync,
	mkdtempSync,
	openSync,
	readFileSync,
	renameSync,
	rmSync,
	unlinkSync,
	writeFileSync,
} from 'node:fs';
import { join } from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { conversation } from './conversation.ts';
import { approvedRows, type ExportRow } from './exportRows.ts';
import { reviewers } from './grade.ts';
import { groupPairs, groupRuleVersion } from './group.ts';
import { billing } from './ledger.ts';
import { validationIds } from './split.ts';
import { mix, type Task } from './types.ts';

const version = 'v2';
const tasks = Object.keys(mix) as Task[];
const target = Object.values(mix).reduce((total, count) => total + count, 0);

function loadCheckpoint(file: string) {
	const db = new DatabaseSync(file, { readOnly: true });
	try {
		db.exec('BEGIN');
		const counts = db
			.prepare("SELECT task, count(*) n FROM pairs WHERE verdict = 'approve' GROUP BY task")
			.all();
		if (
			billing(db).target !== target ||
			counts.length !== tasks.length ||
			counts.some(({ task, n }) => mix[task as Task] !== n)
		)
			throw new Error(
				'Export requires the complete 45,000-pair checkpoint with all task quotas filled.',
			);
		return approvedRows(db);
	} finally {
		db.close();
	}
}

function writeSplit(
	file: string | null,
	rows: readonly ExportRow[],
	groups: ReadonlyMap<string, string>,
	validation: ReadonlySet<string>,
	isValidation: boolean,
) {
	const hash = createHash('sha256');
	const byTask: Partial<Record<Task, number>> = {};
	let count = 0;
	let groupCount = 0;
	const fd = file === null ? null : openSync(file, 'wx', 0o600);
	let chunk = '';
	function flush() {
		if (!chunk) return;
		hash.update(chunk);
		if (fd !== null) writeFileSync(fd, chunk);
		chunk = '';
	}
	try {
		for (const row of rows) {
			const { id, task, provenance } = row;
			if (validation.has(id) !== isValidation) continue;
			const group = groups.get(id);
			if (!group || validation.has(group) !== isValidation)
				throw new Error('Inconsistent split group.');
			if (id === group) groupCount++;
			byTask[task] = (byTask[task] ?? 0) + 1;
			count++;
			chunk += `${JSON.stringify({ version, id, task, group, messages: conversation(row), provenance })}\n`;
			if (chunk.length >= 256 * 1024) flush();
		}
		flush();
		if (fd !== null) fsyncSync(fd);
	} finally {
		if (fd !== null) closeSync(fd);
	}
	return { rows: count, groups: groupCount, byTask, sha256: hash.digest('hex') };
}

async function fileHash(path: string) {
	const hash = createHash('sha256');
	for await (const block of createReadStream(path)) hash.update(block);
	return hash.digest('hex');
}

export async function publishExport(root: string, rows: readonly ExportRow[]) {
	const groups = groupPairs(rows);
	const validation = validationIds(rows, groups);
	if (!validation.size || validation.size === rows.length)
		throw new Error('Cannot split the corpus into independent groups.');
	const dir = join(root, version);
	mkdirSync(root, { recursive: true, mode: 0o700 });
	const staging = existsSync(dir) ? null : mkdtempSync(join(root, `.${version}-`));
	try {
		const files = {
			'train.jsonl': writeSplit(
				staging && join(staging, 'train.jsonl'),
				rows,
				groups,
				validation,
				false,
			),
			'validation.jsonl': writeSplit(
				staging && join(staging, 'validation.jsonl'),
				rows,
				groups,
				validation,
				true,
			),
		};
		const manifest = {
			version,
			approved: rows.length,
			grouping: groupRuleVersion,
			validationFraction: 0.05,
			groups: files['train.jsonl'].groups + files['validation.jsonl'].groups,
			reviewers: { glm: reviewers.glm.model, qwen4: reviewers.qwen4.model },
			files,
		};
		const data = `${JSON.stringify(manifest, null, 2)}\n`;
		if (staging) {
			writeFileSync(join(staging, 'manifest.json'), data, { mode: 0o600, flush: true });
			renameSync(staging, dir);
		} else {
			if (readFileSync(join(dir, 'manifest.json'), 'utf8') !== data)
				throw new Error(
					`The current corpus or export settings differ from ${version}. Preserve that version and publish a new one.`,
				);
			for (const [file, expected] of Object.entries(files)) {
				if ((await fileHash(join(dir, file))) !== expected.sha256)
					throw new Error(`Checksum mismatch for ${version}/${file}. Restore the original export.`);
			}
		}
		return manifest;
	} finally {
		if (staging && existsSync(staging)) rmSync(staging, { recursive: true });
	}
}

export async function exportCorpus(root: string) {
	const dir = join(root, 'corpus');
	const file = join(dir, 'ledger.sqlite');
	if (!existsSync(file)) throw new Error('Missing corpus ledger. Restore it before exporting.');
	const lock = join(dir, 'lock');
	writeFileSync(lock, String(process.pid), { flag: 'wx', mode: 0o600 });
	try {
		return await publishExport(join(dir, 'exports'), loadCheckpoint(file));
	} finally {
		unlinkSync(lock);
	}
}
