import assert from 'node:assert/strict';
import test from 'node:test';
import {
	isSafeRewrite,
	type RewriteSafetyOutcome,
	rewriteSafetyFailure,
} from '../src/rewriteSafety.ts';

function accepts(original: string, ...responses: string[]) {
	for (const response of responses) {
		assert.equal(isSafeRewrite(original, response), true, response);
	}
}

function rejects(original: string, ...responses: string[]) {
	for (const response of responses) {
		assert.equal(isSafeRewrite(original, response), false, response);
	}
}

test('accepts extensive rewording beyond thirty percent when protected values survive', () => {
	accepts(
		'hey can u send me that report asap coz i need it today for the meeting',
		'Hello, could you please send me that report as soon as possible? I need it today for the meeting.',
	);
	accepts('Please send it to Ana.', 'Could you send it to Ana?');
	accepts('Can you send it?', 'Please send it.');
	accepts('Please can you help Renée?', 'Can you help Renée?');
	accepts('May I send it to you?', 'Can I send it to you?');
});

test('accepts valid multi-sentence rewrites and harmless openings', () => {
	accepts('I cant come because I am sick.', 'I cannot come. I am sick.');
	accepts('I cannot come. I am sick.', 'I cannot come because I am sick.');
	accepts('Ana cant come today because she is sick.', 'Ana cannot come today. She is sick.');
	accepts('Send the file to Ana.', 'Hello, please send the file to Ana.');
	accepts('Send it today.', 'Hi there, please send it today.');
});

test('preserves names at the start, hyphenated names, accents and possessives', () => {
	accepts('Mary will send it tomorrow.', 'Tomorrow, Mary will send it.');
	accepts('Please thank Jean-Luc and Renée.', 'Thank Jean-Luc and Renée.');
	accepts("José's book is here.", 'The book of José is here.');
	accepts('thanks anna for your help', 'Thank you, Anna, for your help.');
	accepts('Please send it to Dr Patel.', 'Please send it to Patel.');
});

test('preserves spelled months, weekdays, relative dates and meridiem times', () => {
	accepts('I will call on Monday, January 5 at 3 pm.', 'I will call on Monday, Jan 5 at 3 PM.');
	accepts('The train arrives in May.', 'The train arrives in May.');
	accepts('The meeting is in May.', 'The meeting is in May.');
	accepts('The train leaves at 3:30 pm.', 'Please note that the train leaves at 3:30 PM.');
	accepts('I saw him last week.', 'I saw him last week, thank you.');
	accepts('See you tomorrow morning.', 'See you tomorrow morning.');
});

test('rejects changed, dropped or added names', () => {
	rejects('Thank John for your help.', 'Thank Jon for your help.', 'Thank you for your help.');
	rejects('Send it to Ana.', 'Send it.', 'Send it to Anna.');
	rejects('Send it today.', 'Send it to Ana today.');
	rejects('I will call you.', 'Sarah will call you.');
	rejects('Mary will call you.', 'She will call you.');
	rejects('Jean-Luc called Renée.', 'Jean Luc called Renee.', 'Jean-Luc called Renee.');
	rejects('José called.', 'Jose called.');
	rejects('Please send it.', 'Dear Sarah, please send it.');
	rejects('thanks anna for your help', 'thanks ben for your help');
});

test('rejects changed, dropped or added spelled and relative dates', () => {
	rejects('The meeting is in January.', 'The meeting is in February.', 'The meeting is on Monday.');
	rejects('The meeting is in May.', 'The meeting is in June.', 'The meeting is in March.');
	rejects('I will call on Monday.', 'I will call on Tuesday.', 'I will call you.');
	rejects('I will send it today.', 'I will send it tomorrow.', 'I will send it.');
	rejects('Send it.', 'Send it tomorrow.');
	rejects('I saw him next week.', 'I saw him this week.', 'I saw him.');
	rejects('today and tomorrow', 'today', 'tomorrow and today');
	rejects('See you tomorrow morning.', 'See you tomorrow.');
});

test('rejects changed or dropped meridiem times', () => {
	rejects('The train leaves at 3 pm.', 'The train leaves at 3 am.', 'The train leaves at 3.');
	rejects('The train leaves at 3:30 PM.', 'The train leaves at 3:30 AM.');
});

test('rejects changed numbers, links, email addresses and mentions', () => {
	rejects('Send three copies.', 'Send four copies.');
	rejects('Please reply next Monday.', 'Please reply this Monday.');
	rejects('Please pay $5 today.', 'Please pay $6 today.', 'Please pay today.');
	rejects('Email ana@example.com today.', 'Email ana@other.com today.');
	rejects('Ping @ana today.', 'Ping @ben today.');
	rejects('See https://example.com/a today.', 'See https://example.com/b today.');
	rejects('Pay $5 and $5 today.', 'Pay $5 today.');
});

test('distinguishes a predicate pronoun from a count', () => {
	accepts('The file is the one that needs approval.', 'The file needs approval.');
	accepts('Ana was the one who signed it.', 'Ana signed it.');
	rejects('I ordered one.', 'I ordered two.', 'I ordered it.');
	rejects('Keep the one copy that is signed.', 'Keep the copy that is signed.');
	rejects('One person is the one who signed.', 'People signed.');
	rejects('The price is one hundred dollars.', 'The price is a hundred dollars.');
	rejects('I counted one that was broken.', 'I counted two that were broken.');
});

test('rejects model wrappers, commentary and unsafe suggestions', () => {
	rejects(
		'Send it today.',
		'Sure! Send it today.',
		"Here's a clearer version: Send it today.",
		'Rewrite: Send it today.',
		'Send it today. Hope this helps!',
		'You could say: please send it today.',
		'As an AI, send it today.',
	);
});

test('accepts a harmless opening without an invented name', () => {
	accepts('Send it to John.', 'Hello, please send it to John.');
});

test('classifies the safety failure that rejects a rewrite', () => {
	const cases: [string, string, RewriteSafetyOutcome | null][] = [
		['Send it to John.', 'Hello, please send it to John.', null],
		['We met on 3 May 2026.', 'We met on 4 May 2026.', 'protected'],
		['Send it today.', "Here's a clearer version: Send it today.", 'wrapper'],
		['The meeting is in January.', 'The meeting is in February.', 'dates'],
		['Send it to Ana.', 'Send it to Anna.', 'names'],
		['Send three copies.', 'Send four copies.', 'quantities'],
	];
	for (const [original, response, expected] of cases) {
		assert.equal(rewriteSafetyFailure(original, response), expected, response);
		assert.equal(isSafeRewrite(original, response), expected === null, response);
	}
});
