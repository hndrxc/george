import assert from 'node:assert/strict';
import { once } from 'node:events';
import { createChecker } from '../src/checker.ts';
import { createGeorgeServer } from '../src/server.ts';
import type { Edit, Sentence } from '../src/types.ts';
import chat from './chat.ts';
import type { Example } from './example.ts';
import mail from './mail.ts';
import technical from './technical.ts';

const cases: (Example & { id: string })[] = [];
for (const [group, examples] of Object.entries({ mail, chat, technical })) {
	for (const [i, example] of examples.entries()) {
		cases.push({ id: `${group}-${i + 1}`, ...example });
	}
}

const clean = cases.filter(({ expected }) => !expected).length;
assert(cases.length >= 50 && clean * 2 >= cases.length && clean < cases.length);
assert.equal(new Set(cases.map(({ text }) => text)).size, cases.length, 'Duplicate input');

function apply(text: string, edits: Edit[]) {
	let corrected = '';
	let offset = 0;
	for (const edit of edits) {
		assert(offset <= edit.start && edit.start <= edit.end && edit.end <= text.length);
		corrected += text.slice(offset, edit.start) + edit.replacement;
		offset = edit.end;
	}
	return corrected + text.slice(offset);
}

async function compare(model: string) {
	const extensionId = 'abcdefghijklmnopabcdefghijklmnop';
	const server = createGeorgeServer(extensionId, createChecker(model));
	await once(server.listen(0, '127.0.0.1'), 'listening');
	const address = server.address();
	assert(address && typeof address !== 'string');
	const url = `http://127.0.0.1:${address.port}/v1/check`;

	async function check(sentence: Sentence) {
		const start = performance.now();
		const response = await fetch(url, {
			method: 'POST',
			headers: { Origin: `chrome-extension://${extensionId}`, 'Content-Type': 'application/json' },
			body: JSON.stringify({ sentences: [sentence] }),
		});
		assert(response.ok, `${model} ${sentence.id}: HTTP ${response.status}`);
		const { results } = (await response.json()) as { results: { id: string; edits: Edit[] }[] };
		assert.equal(results[0].id, sentence.id);
		return { edits: results[0].edits, ms: performance.now() - start };
	}

	try {
		const warmup = await check({ id: 'warmup', text: 'The library opens every morning.' });
		const flagged: string[] = [];
		const missed: string[] = [];
		const different: string[] = [];
		const times: number[] = [];
		const cached = new Set<string>();
		for (const { id, text, before, expected } of cases) {
			assert(!cached.has(text), `Earlier correction would warm the cache for ${id}`);
			const { edits, ms } = await check({ id, text, before });
			times.push(ms);
			const corrected = apply(text, edits);
			cached.add(corrected);
			if (!expected) {
				if (edits.length) flagged.push(id);
			} else if (!edits.length) missed.push(id);
			else if (corrected !== expected) different.push(id);
		}
		times.sort((a, b) => a - b);
		const middle = Math.floor(times.length / 2);
		const median = (times[middle] + times[Math.floor((times.length - 1) / 2)]) / 2;
		console.log(
			JSON.stringify({
				model,
				clean,
				flagged,
				flaggedPercent: Number(((100 * flagged.length) / clean).toFixed(2)),
				errors: cases.length - clean,
				exact: cases.length - clean - missed.length - different.length,
				missed,
				different,
				warmupMs: Math.round(warmup.ms),
				medianMs: Math.round(median),
				p95Ms: Math.round(times[Math.ceil(times.length * 0.95) - 1]),
				meetsTargets: flagged.length / clean < 0.05 && median < 1000,
			}),
		);
	} finally {
		await server[Symbol.asyncDispose]();
	}
}

for (const model of ['qwen3.5:4b', 'qwen3.5:2b']) await compare(model);
