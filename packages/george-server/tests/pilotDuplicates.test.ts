import assert from 'node:assert/strict';
import test from 'node:test';
import bulletins from '../eval/bulletins.ts';
import type { Example } from '../eval/example.ts';
import independentRewrites from '../eval/independentRewrites.ts';
import mail from '../eval/mail.ts';
import workplace from '../eval/workplace.ts';
import { createDeduplicator } from '../pilot/duplicates.ts';

const sentence = 'Maren hums quietly while folding linens near the open window.';

test('excludes evaluation prompts, corrections, context, rewrites and public emails on either side', () => {
	const dedup = createDeduplicator();
	const examples: Example[] = [...workplace, ...mail];
	const inputs = [
		workplace[0].text,
		examples.find((entry) => entry.expected)?.expected,
		examples.find((entry) => entry.before)?.before,
		independentRewrites.formal[0],
		Object.values(bulletins)[0][0],
	];
	for (const example of inputs) {
		assert(example);
		const variant = `  ${example.toUpperCase().replaceAll(' ', '  ')}! `;
		assert.equal(dedup({ task: 'grammar', input: variant, output: sentence }), 'benchmark');
		assert.equal(dedup({ task: 'clearer', input: sentence, output: variant }), 'benchmark');
	}
	assert.equal(dedup({ task: 'clean', input: sentence, output: sentence }), null);
});

test('blocks near copies and template substitutions across inputs and targets without poisoning later pairs', () => {
	const dedup = createDeduplicator();
	const output =
		'Please deliver the signed contract to Priya before the Friday deadline tomorrow afternoon.';
	assert.equal(dedup({ task: 'formal', input: sentence, output }), null);
	const different = 'The kittens sleep beside the wooden basket.';
	for (const variant of [
		output.replace('Priya', 'Omar').replace('Friday', 'Monday'),
		output.replace('contract', 'agreement'),
		`${output} The other copy can wait.`,
		sentence.toUpperCase(),
	]) {
		assert.equal(dedup({ task: 'clean', input: variant, output: different }), 'duplicate');
	}
	assert.equal(dedup({ task: 'clean', input: different, output: different }), null);
	const distinct = 'The kittens sleep beside the copper kettle.';
	assert.equal(dedup({ task: 'clean', input: distinct, output: distinct }), null);
});

test('normalizes apostrophes, number formatting and quantity-only substitutions', () => {
	const dedup = createDeduplicator();
	const input = 'Don’t leave two crates worth $1,200 outside.';
	assert.equal(dedup({ task: 'clean', input, output: input }), null);
	for (const variant of [
		"Don't leave two crates worth $1200 outside.",
		'Don’t leave three crates worth $700 outside.',
	]) {
		assert.equal(dedup({ task: 'clean', input: variant, output: variant }), 'duplicate');
	}
});
