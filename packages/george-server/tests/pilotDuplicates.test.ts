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

test('matches long containment in both directions with long extras but not short containment', () => {
	const base = 'alpha bravo charlie delta echo foxtrot golf hotel india juliett kilo lima';
	const extra =
		'mike november oscar papa quebec romeo sierra tango uniform victor whiskey xray yankee zulu amber birch cedar dune ember flint grove harbor iris juniper kelp lotus maple';
	const long = `${base} ${extra}`;
	const dedup = createDeduplicator();
	assert.equal(dedup({ task: 'clean', input: long, output: long }), null);
	const ten = 'alpha bravo charlie delta echo foxtrot golf hotel india juliett';
	assert.equal(dedup({ task: 'clean', input: ten, output: ten }), 'duplicate');
	const seven = 'alpha bravo charlie delta echo foxtrot golf';
	assert.equal(dedup({ task: 'clean', input: seven, output: seven }), null);

	const reverse = createDeduplicator();
	assert.equal(reverse({ task: 'clean', input: base, output: base }), null);
	const wrapped = `mike november oscar papa quebec romeo sierra tango uniform victor ${base} whiskey xray yankee zulu amber birch cedar dune ember flint`;
	assert.equal(reverse({ task: 'clean', input: wrapped, output: wrapped }), 'duplicate');

	const bench = createDeduplicator();
	const containing = `${workplace[0].text} ${extra}`;
	assert.equal(bench({ task: 'clean', input: containing, output: containing }), 'benchmark');
});

test('counts repeated tokens with multiplicity regardless of order', () => {
	const dedup = createDeduplicator();
	const stored = 'red red red blue blue green green gold gold silver';
	assert.equal(dedup({ task: 'clean', input: stored, output: stored }), null);
	const shuffled = 'silver gold red green blue gold red blue green red';
	assert.equal(dedup({ task: 'clean', input: shuffled, output: shuffled }), 'duplicate');
	const skewed = 'red blue green gold silver red red red red red';
	assert.equal(dedup({ task: 'clean', input: skewed, output: skewed }), null);
	assert.equal(dedup({ task: 'clean', input: skewed, output: skewed }), 'duplicate');
});

test('applies the overlap threshold to scattered tokens at sizes eight and ten', () => {
	const dedup = createDeduplicator();
	const ten = 'alpha bravo charlie delta echo foxtrot golf hotel india juliett';
	assert.equal(dedup({ task: 'clean', input: ten, output: ten }), null);
	const sharedEight = 'juliett india hotel golf echo delta xray yankee alpha bravo';
	assert.equal(dedup({ task: 'clean', input: sharedEight, output: sharedEight }), 'duplicate');
	const sharedSeven = 'xray alpha yankee bravo zulu charlie hotel golf echo delta';
	assert.equal(dedup({ task: 'clean', input: sharedSeven, output: sharedSeven }), null);

	const small = createDeduplicator();
	const eight = 'amber birch cedar dune ember flint grove harbor';
	assert.equal(small({ task: 'clean', input: eight, output: eight }), null);
	const sharedSevenOfEight = 'iris grove flint ember dune cedar birch amber';
	assert.equal(
		small({ task: 'clean', input: sharedSevenOfEight, output: sharedSevenOfEight }),
		'duplicate',
	);
	const sharedSixOfEight = 'iris juniper amber birch cedar dune ember flint';
	assert.equal(small({ task: 'clean', input: sharedSixOfEight, output: sharedSixOfEight }), null);
});

test('does not near-match short sides but still exact-matches them', () => {
	const dedup = createDeduplicator();
	const seven = 'alpha bravo charlie delta echo foxtrot golf';
	assert.equal(dedup({ task: 'clean', input: seven, output: seven }), null);
	assert.equal(dedup({ task: 'clean', input: seven, output: seven }), 'duplicate');
	const variant = 'alpha bravo charlie delta echo foxtrot hotel';
	assert.equal(dedup({ task: 'clean', input: variant, output: variant }), null);
	assert.equal(dedup({ task: 'clean', input: variant, output: variant }), 'duplicate');
});
