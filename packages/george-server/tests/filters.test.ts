import assert from 'node:assert/strict';
import test from 'node:test';
import { isSafeCorrection } from '../src/filters.ts';

function rejects(original: string, ...responses: string[]) {
	for (const response of responses) {
		assert.equal(isSafeCorrection(original, response), false, response);
	}
}

test('accepts corrections around protected values and existing quotations', () => {
	assert.ok(isSafeCorrection('She say “we cant go”.', 'She says “we can’t go”.'));
	assert.ok(isSafeCorrection('Its Josés book.', "It's José's book."));
	assert.ok(isSafeCorrection('He dont\nknow.', "He doesn't\nknow."));
	assert.ok(isSafeCorrection('Note: @Sam owe $4.50', 'Note: @Sam owes $4.50.'));
	assert.ok(isSafeCorrection('The rate are −1.25%.', 'The rate is −1.25%.'));
});

test('preserves emoji while allowing edits to adjacent words', () => {
	const face = '\u{1f600}';
	const developer = '\u{1f469}\u{1f3fd}\u200d\u{1f4bb}';
	const sentence = `${face} They was late for work.`;
	assert.ok(isSafeCorrection(sentence, `${face} They were late for work.`));
	rejects(sentence, 'They were late for work.', '\u{1f601} They were late for work.');
	rejects(
		`Hello ${developer}!`,
		`Hello ${developer.replace('\u{1f3fd}', '')}!`,
		`Hello ${developer.replace('\u200d', '')}!`,
	);
});

test('rejects wrappers, new lines and empty or non-sentence responses', () => {
	const text = 'She went home.';
	rejects(text, '', '  ', '...', '[]', 'null', 'N/A', 'Unchanged.', `**${text}**`, `- ${text}`);
	for (const [left, right] of [
		['"', '"'],
		["'", "'"],
		['“', '”'],
		['‘', '’'],
		['«', '»'],
		['`', '`'],
	]) {
		rejects(text, left + text + right, `She ${left}went${right} home.`);
	}
	for (const separator of ['\n', '\r', '\r\n', '\u0085', '\u2028', '\u2029']) {
		rejects(text, `${text}${separator}`, `She${separator}went home.`);
	}
	rejects('She went\nhome.', 'She went\n\nhome.');
});

test('accepts a punctuation and capitalization split of a run-on', () => {
	assert.ok(isSafeCorrection('She dont know he is late.', "She doesn't know. He is late."));
	assert.ok(isSafeCorrection('She went home he was tired.', 'She went home. He was tired.'));
	assert.ok(isSafeCorrection('She went home, he was tired.', 'She went home. He was tired.'));
	assert.ok(isSafeCorrection('She went home; he was tired.', 'She went home. He was tired.'));
	assert.ok(isSafeCorrection('She went home He was tired.', 'She went home. He was tired.'));
	assert.ok(isSafeCorrection('She went home he was tired!', 'She went home! He was tired!'));
	assert.ok(
		isSafeCorrection('She counted 3 cats he ran away.', 'She counted 3 cats. He ran away.'),
	);
	assert.ok(isSafeCorrection('She counted 3 he ran away.', 'She counted 3. He ran away.'));
	assert.ok(
		isSafeCorrection(
			'She emailed me@example.org he replied quickly.',
			'She emailed me@example.org. He replied quickly.',
		),
	);
	assert.ok(
		isSafeCorrection(
			'Tell @Sam_perkins she went home he was tired.',
			'Tell @Sam_perkins she went home. He was tired.',
		),
	);
	assert.ok(isSafeCorrection('He dont\nknow she is late.', "He doesn't\nknow. She is late."));
	assert.ok(isSafeCorrection('She went home. he was tired.', 'She went home. He was tired.'));
});

test('rejects arbitrary or extra sentences presented as a split', () => {
	const runOn = 'She went home he was tired.';
	rejects(
		runOn,
		'She went home. Dogs barked loudly.',
		'She went home. They were tired.',
		'She went home. he was tired.',
		'She went home.  He was tired.',
		'She went home. He invented that story.',
		'She went home. He was tired. He slept.',
		'She went home. He was tired. I changed the verb.',
		'She went home. He was tired. Hope this helps.',
		'She went home. He was tired. Explanation: run-on.',
		'Sure, she went home. He was tired.',
		'She went home.\nHe was tired.',
		'She went home. “He was tired.”',
	);
	rejects('She went home.', 'She went home. He was tired.');
	rejects('He tired she went home.', 'She went home. He tired.');
	rejects('She went home\nhe was tired.', 'She went home. He was tired.');
	rejects('She counted 3 cats he ran away.', 'She counted 4 cats. He ran away.');
	rejects('Tell @Sam she went home he was tired.', 'Tell @Ada she went home. He was tired.');
	rejects('She said “go home he was tired”.', 'She said "go home. He was tired".');
});

test('rejects model introductions, explanations and status messages', () => {
	const text = 'She went home.';
	rejects(
		text,
		`Corrected: ${text}`,
		`  Here’s the corrected sentence: ${text}`,
		`Sure! ${text}`,
		`The correct sentence is: ${text}`,
		`Here you go: ${text}`,
		`SENTENCE: ${text}`,
		`${text} Explanation: past tense.`,
		`${text} (Corrected)`,
		`${text} I changed the verb.`,
		'No changes needed.',
		'The sentence is already grammatically correct.',
		'Looks good as is.',
	);
});

test('preserves signs, precision, separators, percentages and Unicode digits', () => {
	for (const [from, to] of [
		['-2', '2'],
		['+5', '-5'],
		['.5', '5'],
		['13.50', '13.5'],
		['1,200', '1.200'],
		['12:30', '12/30'],
		['1/2', '1 2'],
		['1e-6', '1e6'],
		['$9', '€9'],
		['4%', '4'],
		['٣', '٤'],
	]) {
		rejects(`The value is ${from}.`, `The value is ${to}.`);
	}
});

test('distinguishes URL contents from adjacent sentence punctuation', () => {
	const url = 'https://EXAMPLE.org:8080/a_(b)?q=One&v=2#Top';
	assert.ok(isSafeCorrection(`Visit (${url}), please`, `Visit (${url}), please.`));
	assert.ok(isSafeCorrection(`Go to ${url}!`, `Go to ${url}.`));
	assert.ok(isSafeCorrection('See www.example.org/help', 'See www.example.org/help.'));
	rejects(
		`Visit ${url}.`,
		...['EXAMPLE', '8080', '(b)', 'One', '2', 'Top'].map(
			(part) => `Visit ${url.replace(part, 'x')}.`,
		),
	);
	rejects('See https://a.test/a_(b).', 'See https://a.test/a_(b.');
	rejects('See www.example.org/help.', 'See www.example.org/Help.');
	rejects('See example.org/help.', 'See example.net/help.');
});

test('protects complete addresses and mentions without freezing punctuation', () => {
	const address = 'Jane.Doe+team-2@sub.example.co.uk';
	assert.ok(isSafeCorrection(`Ask <${address}> and @J.doe-2`, `Ask <${address}> and @J.doe-2.`));
	assert.ok(isSafeCorrection(`Hi @Sam email ${address}.`, `Hi @Sam, email ${address}!`));
	rejects(
		`Ask (${address}).`,
		`Ask (${address.toLowerCase()}).`,
		`Ask (${address.replace('+team', '')}).`,
	);
	rejects('Ask @J.doe-2, please.', 'Ask @J.doe-3, please.', 'Ask @j.doe-2, please.');
	rejects('Please ask @Zoë.', 'Please ask @Zoé.');
});

test('preserves multiplicity and order across protected value types', () => {
	for (const value of ['12', 'https://a.test', 'me@example.org', '@Team']) {
		rejects('I saw it.', `I saw ${value}.`);
		rejects(`I saw ${value}.`, 'I saw it.', `I saw ${value} and ${value}.`);
		rejects(`I saw ${value} and ${value}.`, `I saw ${value}.`);
	}
	rejects('Tell @Ada to bring 4.', 'Bring 4 to @Ada.');
	rejects('Tell @Ada and @Ben.', 'Tell @Ben and @Ada.');
});
