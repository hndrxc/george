import assert from 'node:assert/strict';
import { once } from 'node:events';
import { createGeorgeServer } from '../src/server.ts';
import type { Edit, Sentence } from '../src/types.ts';
import chat from './chat.ts';
import type { Example } from './example.ts';
import mail from './mail.ts';
import publicMail from './publicMail.ts';
import rewrites from './rewrites.ts';
import technical from './technical.ts';

const heldOut = process.argv.includes('--writing');
const cases: (Example & { id: string })[] = [];
const groups: Record<string, Example[]> = heldOut
	? Object.fromEntries(
			Object.entries(publicMail).map(([url, sentences]) => [
				url.split('/').at(-1),
				sentences.map((text) => ({ text })),
			]),
		)
	: { mail, chat, technical };
for (const [group, examples] of Object.entries(groups)) {
	for (const [i, example] of examples.entries()) {
		cases.push({ id: `${group}-${i + 1}`, ...example });
	}
}

const clean = cases.filter(({ expected }) => !expected).length;
assert(
	cases.length >= 50 &&
		clean * 2 >= cases.length &&
		(heldOut ? clean === cases.length : clean < cases.length),
);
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

function median(times: number[]) {
	times.sort((a, b) => a - b);
	return Math.round(
		(times[Math.floor(times.length / 2)] + times[Math.floor((times.length - 1) / 2)]) / 2,
	);
}

async function compareRewrites(model: string, base: string, headers: Record<string, string>) {
	const times: number[] = [];
	const byTone: Record<string, { offered: number; total: number; medianMs: number }> = {};
	let shortened = 0;
	for (const [tone, inputs] of Object.entries(rewrites)) {
		let offered = 0;
		const durations = [];
		for (const text of inputs) {
			const start = performance.now();
			const res = await fetch(`${base}/rewrite`, {
				method: 'POST',
				headers,
				body: JSON.stringify({ text, tone }),
			});
			assert(res.ok, `${model} ${tone}: HTTP ${res.status}`);
			const { rewrite } = (await res.json()) as { rewrite: string | null };
			durations.push(performance.now() - start);
			if (!rewrite) continue;
			offered++;
			if (tone === 'shorter' && rewrite.split(/\s+/).length < text.split(/\s+/).length) shortened++;
		}
		times.push(...durations);
		byTone[tone] = { offered, total: inputs.length, medianMs: median(durations) };
	}
	console.log(JSON.stringify({ model, byTone, shortened, rewriteMedianMs: median(times) }));
}

async function compare(model: string) {
	const extensionId = 'abcdefghijklmnopabcdefghijklmnop';
	const server = createGeorgeServer(extensionId, { defaultModel: model });
	await once(server.listen(0, '127.0.0.1'), 'listening');
	const address = server.address();
	assert(address && typeof address !== 'string');
	const base = `http://127.0.0.1:${address.port}/v1`;
	const headers = {
		Origin: `chrome-extension://${extensionId}`,
		'Content-Type': 'application/json',
	};

	async function check(sentence: Sentence) {
		const start = performance.now();
		const response = await fetch(`${base}/check`, {
			method: 'POST',
			headers,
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
		const medianMs = median(times);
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
				medianMs,
				p95Ms: Math.round(times[Math.ceil(times.length * 0.95) - 1]),
				meetsTargets: flagged.length / clean < 0.05 && medianMs < 1000,
			}),
		);
		if (heldOut) await compareRewrites(model, base, headers);
	} finally {
		await server[Symbol.asyncDispose]();
	}
}

for (const model of ['qwen3.5:4b', 'qwen3.5:2b']) await compare(model);
