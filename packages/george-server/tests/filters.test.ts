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
