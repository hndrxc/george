import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { type TestContext, test } from 'node:test';
import { exportCorpus, publishExport } from '../pilot/export.ts';
import { createLedger } from '../pilot/ledger.ts';
import { identify } from '../pilot/pipeline.ts';
import { teachers } from '../pilot/teacher.ts';

function directory(t: TestContext) {
	const path = mkdtempSync(join(tmpdir(), 'george-export-'));
	t.after(() => rmSync(path, { recursive: true, force: true }));
	return path;
}

test('missing, locked and unfinished ledgers never publish a split or take over a lock', async (t) => {
	const root = directory(t);
	const dir = join(root, 'corpus');
	await assert.rejects(exportCorpus(root), /Missing corpus ledger/);
	assert.equal(existsSync(dir), false);
	mkdirSync(dir);
	const db = new DatabaseSync(join(dir, 'ledger.sqlite'));
	createLedger(db);
	db.close();
	const lock = join(dir, 'lock');
	await assert.rejects(exportCorpus(root), /45,000/);
	assert.equal(existsSync(lock), false);
	writeFileSync(lock, 'other run');
	await assert.rejects(exportCorpus(root), { code: 'EEXIST' });
	assert.equal(readFileSync(lock, 'utf8'), 'other run');
	assert.equal(existsSync(join(dir, 'exports')), false);
});

test('published conversations cover each ID once and cannot be silently replaced or repaired', async (t) => {
	const root = directory(t);
	const colours =
		'blue amber orange pink yellow ochre brown green black white purple red tan jade coral violet teal silver grey navy';
	const rows = colours.split(' ').map((colour) => {
		const input = `The colour is ${colour}.`;
		return {
			...identify('clean', { input, output: input }),
			provenance: {
				source: 'pilot-qwen',
				model: teachers.qwen.model,
				reasoning: null,
				attempt: null,
				style: null,
				seed: null,
			},
		};
	});
	const manifest = await publishExport(root, rows);
	const dir = join(root, manifest.version);
	const originals = new Map(rows.map((row) => [row.id, row]));
	for (const [name, stats] of Object.entries(manifest.files)) {
		const bytes = readFileSync(join(dir, name));
		assert.equal(createHash('sha256').update(bytes).digest('hex'), stats.sha256);
		const lines = bytes.toString('utf8').trimEnd().split('\n');
		assert.equal(lines.length, stats.rows);
		for (const line of lines) {
			const entry = JSON.parse(line);
			const source = originals.get(entry.id);
			assert.ok(source);
			assert.deepEqual(entry.provenance, source.provenance);
			assert.equal(entry.messages[2].content, source.output);
			originals.delete(entry.id);
		}
	}
	assert.equal(originals.size, 0);
	assert.deepEqual(JSON.parse(readFileSync(join(dir, 'manifest.json'), 'utf8')), manifest);
	assert.deepEqual(await publishExport(root, rows), manifest);
	await assert.rejects(publishExport(root, rows.slice(1)), /differ/);
	const file = join(dir, 'validation.jsonl');
	writeFileSync(file, 'corrupt');
	await assert.rejects(publishExport(root, rows), /Checksum mismatch/);
	assert.equal(readFileSync(file, 'utf8'), 'corrupt');
});
