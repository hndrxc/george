import assert from 'node:assert/strict';
import test from 'node:test';
import { modelsFor } from '../eval/models.ts';

test('running the two groups separately never repeats or skips a candidate', () => {
	const baselines = modelsFor();
	const alternatives = modelsFor('alternatives');
	const all = modelsFor('all');
	assert.deepEqual([...baselines, ...alternatives], all);
	assert.equal(new Set(all).size, 9);
	assert.equal(alternatives.length, 7);
});

test('isolates the requested model, including quantized variants', () => {
	for (const tag of ['qwen3.5:4b', 'qwen3.5:4b-q8_0', 'gemma4:e4b-it-qat']) {
		assert.deepEqual(modelsFor(tag), [tag]);
	}
});

test('rejects unlisted, remote and ambiguous selectors without echoing input', () => {
	for (const selection of [
		'',
		'all ',
		'qwen3.5',
		'qwen3.5:2b-cloud',
		'https://example.org/model',
	]) {
		assert.throws(
			() => modelsFor(selection),
			(error: unknown) =>
				error instanceof Error && (!selection || !error.message.includes(selection)),
		);
	}
});
