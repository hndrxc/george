import assert from 'node:assert/strict';
import { once } from 'node:events';
import { parseArgs } from 'node:util';
import { createRewriter, type RewriteOutcome } from '../src/rewrite.ts';
import { createGeorgeServer } from '../src/server.ts';
import type { Edit, Sentence } from '../src/types.ts';
import chat from './chat.ts';
import type { Example } from './example.ts';
import mail from './mail.ts';
import { correctionMetrics, latency } from './metrics.ts';
import { modelsFor } from './models.ts';
import publicMail from './publicMail.ts';
import rewrites from './rewrites.ts';
import { residency, unload } from './runtime.ts';
import stress from './stress.ts';
import technical from './technical.ts';

const { values } = parseArgs({
	options: {
		writing: { type: 'boolean' },
		'rewrites-only': { type: 'boolean' },
		models: { type: 'string' },
	},
});
const extensionId = 'abcdefghijklmnopabcdefghijklmnop';
const headers = {
	Origin: `chrome-extension://${extensionId}`,
	'Content-Type': 'application/json',
};

function examples(groups: Record<string, Example[]>) {
	const cases = Object.entries(groups).flatMap(([group, entries]) =>
		entries.map((example, i) => ({ ...example, id: `${group}-${i + 1}` })),
	);
	const clean = cases.filter(({ expected }) => !expected).length;
	assert(cases.length >= 50 && clean * 2 >= cases.length);
	assert.equal(new Set(cases.map(({ text }) => text)).size, cases.length, 'Duplicate input');
	return cases;
}

const mixed = examples({ mail, chat, technical });
const heldOut = examples(
	Object.fromEntries(
		Object.entries(publicMail).map(([url, sentences]) => [
			url.split('/').at(-1),
			sentences.map((text) => ({ text })),
		]),
	),
);

function apply(text: string, edits: Edit[]) {
	let corrected = '';
	let offset = 0;
	for (const { start, end, replacement } of edits) {
		assert(offset <= start && start <= end && end <= text.length);
		corrected += text.slice(offset, start) + replacement;
		offset = end;
	}
	return corrected + text.slice(offset);
}

async function compare(model: string) {
	const decisions: RewriteOutcome[] = [];
	const server = createGeorgeServer(extensionId, {
		defaultModel: model,
		rewriteForModel: (name) => createRewriter(name, (decision) => decisions.push(decision)),
	});
	await once(server.listen(0, '127.0.0.1'), 'listening');
	const address = server.address();
	assert(address && typeof address !== 'string');
	const base = `http://127.0.0.1:${address.port}/v1`;
	const cached = new Set<string>();

	async function request(path: string, payload: object) {
		const start = performance.now();
		const response = await fetch(`${base}/${path}`, {
			method: 'POST',
			headers,
			body: JSON.stringify(payload),
			redirect: 'error',
		});
		if (response.status === 503) {
			process.exitCode = 1;
			return null;
		}
		assert.equal(response.status, 200);
		const body = await response.json();
		return { body, ms: performance.now() - start };
	}

	async function check({ id, text, before = '' }: Sentence) {
		const key = (value: string) => JSON.stringify([before, value]);
		assert(!cached.has(key(text)), `Earlier request would warm the cache for ${id}`);
		const result = await request('check', { sentences: [{ id, text, before }] });
		if (!result) return { corrected: null, ms: 0 };
		const { results } = result.body as { results: { id: string; edits: Edit[] }[] };
		assert.equal(results[0].id, id);
		const corrected = apply(text, results[0].edits);
		cached.add(key(text));
		cached.add(key(corrected));
		return { corrected, ms: result.ms };
	}

	async function corrections(cases: (Sentence & Example)[]) {
		const samples = [];
		for (const example of cases) samples.push({ ...example, ...(await check(example)) });
		return correctionMetrics(samples);
	}

	async function rewriteMetrics(groups: typeof rewrites) {
		const times: number[] = [];
		const outcomes: Partial<Record<RewriteOutcome | 'failed', string[]>> = {};
		const byTone: Record<string, { offered: number; total: number } & ReturnType<typeof latency>> =
			{};
		for (const [tone, inputs] of Object.entries(groups)) {
			let offered = 0;
			const durations = [];
			for (const [i, text] of inputs.entries()) {
				const result = await request('rewrite', { text, tone });
				const reason = result ? decisions.pop() : 'failed';
				assert(reason && !decisions.length, 'Expected one decision per successful rewrite request');
				outcomes[reason] ??= [];
				outcomes[reason].push(`${tone}-${i + 1}`);
				if (!result) continue;
				const { rewrite } = result.body as { rewrite: string | null };
				assert.equal(rewrite !== null, reason === 'offered');
				if (rewrite !== null) offered++;
				durations.push(result.ms);
			}
			times.push(...durations);
			byTone[tone] = { offered, total: inputs.length, ...latency(durations) };
		}
		return {
			...latency(times),
			offered: outcomes.offered?.length ?? 0,
			total: times.length + (outcomes.failed?.length ?? 0),
			byTone,
			outcomes,
		};
	}

	try {
		const warmup = await check({ id: 'warmup', text: 'The library opens every morning.' });
		if (warmup.corrected === null)
			throw new Error(`Cannot run ${model} locally; check Ollama and installed tags`);
		const runtime = await residency(model);
		const report = { model, runtime, warmupMs: Math.round(warmup.ms) };
		const scores = values['rewrites-only'] ? {} : { mixed: await corrections(mixed) };
		if (!values.writing && !values['rewrites-only']) return { ...report, ...scores };
		const fullReport = {
			...report,
			...scores,
			heldOut: values['rewrites-only'] ? undefined : await corrections(heldOut),
			rewrites: await rewriteMetrics(rewrites),
			stress: await rewriteMetrics(stress),
		};
		assert.deepEqual(
			await residency(model),
			runtime,
			`Model residency changed while testing ${model}`,
		);
		return fullReport;
	} finally {
		await server[Symbol.asyncDispose]();
		if (cached.size) await unload(model);
	}
}

for (const model of modelsFor(values.models)) console.log(JSON.stringify(await compare(model)));
