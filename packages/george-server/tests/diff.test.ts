import assert from 'node:assert/strict';
import { test } from 'node:test';
import { wordDiff } from '../src/diff.ts';
import type { Edit } from '../src/types.ts';

function check(original: string, corrected: string, expected?: Edit[]) {
	const edits = wordDiff(original, corrected);
	assert.ok(edits);
	if (expected) assert.deepEqual(edits, expected);
	let cursor = 0;
	let result = '';
	for (const { start, end, replacement } of edits) {
		assert.ok(cursor <= start && start <= end && end <= original.length);
		assert.notEqual(original.slice(start, end), replacement);
		result += original.slice(cursor, start) + replacement;
		cursor = end;
	}
	assert.equal(result + original.slice(cursor), corrected);
}

test('identical sentences yield no edits', () => {
	check('All good here.', 'All good here.', []);
	check('', '', []);
});

test('substitutions include whole words but not the gap between them', () => {
	check('Use there notes.', 'Use their notes.', [{ start: 4, end: 9, replacement: 'their' }]);
	check('She go to school and he run home.', 'She goes to school and he runs home.', [
		{ start: 4, end: 6, replacement: 'goes' },
		{ start: 24, end: 27, replacement: 'runs' },
	]);
	check('We is late.', 'They are late.', [
		{ start: 0, end: 2, replacement: 'They' },
		{ start: 3, end: 5, replacement: 'are' },
	]);
});

test('UTF-16 offsets include both halves of emoji and keep contractions whole', () => {
	check('\u{1F600} They was late.', '\u{1F600} They were late.', [
		{ start: 8, end: 11, replacement: 'were' },
	]);
	check('I cant do this.', 'I can’t do this.', [{ start: 2, end: 6, replacement: 'can’t' }]);
});

test('insertions and deletions take only the necessary whitespace', () => {
	check('We saw cat.', 'We saw a cat.', [{ start: 7, end: 7, replacement: 'a ' }]);
	check('We saw a cat.', 'We saw cat.', [{ start: 7, end: 9, replacement: '' }]);
	check('we go', 'then we go!', [
		{ start: 0, end: 0, replacement: 'then ' },
		{ start: 5, end: 5, replacement: '!' },
	]);
	check('I have alot of time.', 'I have a lot of time.', [
		{ start: 7, end: 11, replacement: 'a lot' },
	]);
});

test('a sentence break and the new capital are one applicable suggestion', () => {
	check('We left early she stayed.', 'We left early. She stayed.', [
		{ start: 13, end: 17, replacement: '. She' },
	]);
	check('We left early, she stayed.', 'We left early. She stayed.', [
		{ start: 13, end: 18, replacement: '. She' },
	]);
});

test('repeated words keep the first matching occurrence', () => {
	check('We had had coffee.', 'We had coffee.', [{ start: 7, end: 11, replacement: '' }]);
	check('She lost lost lost it.', 'She lost it.', [{ start: 9, end: 19, replacement: '' }]);
});

test('punctuation and spacing changes do not spend the word budget', () => {
	check('Wait  here, please!', 'Wait here please.', [
		{ start: 5, end: 6, replacement: '' },
		{ start: 10, end: 11, replacement: '' },
		{ start: 18, end: 19, replacement: '.' },
	]);
	check('One, two; three: four!', 'One: two, three; four?');
});

test('curly and straight apostrophes are equivalent in contractions and possessives', () => {
	assert.deepEqual(wordDiff('I don’t know.', "I don't know."), []);
	assert.deepEqual(wordDiff("I don't know.", 'I don’t know.'), []);
	assert.deepEqual(wordDiff('James’s book is here.', "James's book is here."), []);
	assert.deepEqual(wordDiff("James's book is here.", 'James’s book is here.'), []);
	assert.deepEqual(wordDiff('The dogs’ toys are here.', "The dogs' toys are here."), []);
	assert.deepEqual(wordDiff("The dogs' toys are here.", 'The dogs’ toys are here.'), []);
});

test('apostrophe style is retained next to actual edits and does not spend the budget', () => {
	assert.deepEqual(wordDiff('I can’t go home.', "I can't stay home."), [
		{ start: 8, end: 10, replacement: 'stay' },
	]);
	assert.deepEqual(wordDiff("I can't go home.", 'I can’t stay home.'), [
		{ start: 8, end: 10, replacement: 'stay' },
	]);
	assert.deepEqual(wordDiff('I don’t know.', "I don't really know."), [
		{ start: 8, end: 8, replacement: 'really ' },
	]);
	assert.deepEqual(wordDiff('Don’t wait!', "Don't wait?"), [
		{ start: 10, end: 11, replacement: '?' },
	]);
	assert.deepEqual(wordDiff('I can’t go.', "I won't go."), [
		{ start: 2, end: 7, replacement: "won't" },
	]);
	assert.deepEqual(wordDiff("I can't go.", 'I won’t go.'), [
		{ start: 2, end: 7, replacement: 'won’t' },
	]);
	assert.deepEqual(
		wordDiff(
			'I don’t can’t won’t go home today right now please.',
			"I don't can't won't stay home today right now please.",
		),
		[{ start: 20, end: 22, replacement: 'stay' }],
	);
});

test('emoji offsets are retained with apostrophe equivalence and missing apostrophes still edit', () => {
	assert.deepEqual(wordDiff('\u{1F600} I don’t go.', "\u{1F600} I don't stay."), [
		{ start: 11, end: 13, replacement: 'stay' },
	]);
	assert.deepEqual(wordDiff("\u{1F600} I don't go.", '\u{1F600} I don’t stay.'), [
		{ start: 11, end: 13, replacement: 'stay' },
	]);
	assert.deepEqual(wordDiff('\u{1F600} I don’t know.', "\u{1F600} I don't know."), []);
	check('I cant do this.', "I can't do this.", [{ start: 2, end: 6, replacement: "can't" }]);
	check('I cant do this.', 'I can’t do this.', [{ start: 2, end: 6, replacement: 'can’t' }]);
});

test('the budget counts substitutions once and floors 30% of the original word count', () => {
	const nine = 'one two three four five six seven eight nine';
	const changed = 'a b c four five six seven eight nine';
	assert.equal(wordDiff(nine, changed), null);
	check(`${nine} ten`, `${changed} ten`);
	assert.equal(wordDiff(`${nine} ten`, 'a b c d five six seven eight nine ten'), null);
	assert.equal(wordDiff(nine, `a b c ${nine}`), null);
	assert.equal(wordDiff(nine, 'four five six seven eight nine'), null);
});

test('the two-word minimum allows a shift, not a three-word rewrite', () => {
	check('one two three four', 'zero one two three');
	check('one two three', 'one bright day');
	assert.equal(wordDiff('one two three', 'a bright day'), null);
});

test('small repairs to related words spend half the budget', () => {
	check(
		'The team have went over the numbers and they looks fine too me.',
		'The team has gone over the numbers and they look fine to me.',
	);
	check(
		'Their is three people who needs access to an shared folder.',
		'There are three people who need access to a shared folder.',
	);
	check(
		'The new laptops is more faster, and there battery last longer.',
		'The new laptops are faster, and their battery lasts longer.',
	);
	check("He don't wants them.", "He doesn't want those.");
});

test('unrelated words, negation flips and capitals still spend the full budget', () => {
	assert.equal(
		wordDiff(
			'The release affects weather we migrate tonight or tomorrow.',
			'The release affects the weather we will migrate to tonight or tomorrow.',
		),
		null,
	);
	assert.equal(wordDiff('You can pay and can go.', "You can't pay and can't stay."), null);
	assert.equal(
		wordDiff(
			'Please walk passed the reception desk to meeting room three.',
			'Please walk past the reception desk to Meeting Room Three.',
		),
		null,
	);
	assert.equal(
		wordDiff(
			'Please send the report before lunch today.',
			'Kindly share this document by noon today.',
		),
		null,
	);
});
