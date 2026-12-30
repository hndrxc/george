import assert from 'node:assert/strict';
import test from 'node:test';
import { preservesMeaning } from '../src/rewriteMeaning.ts';

function accepts(original: string, ...responses: string[]) {
	for (const response of responses) {
		assert.equal(preservesMeaning(original, response), true, response);
	}
}

function rejects(original: string, ...responses: string[]) {
	for (const response of responses) {
		assert.equal(preservesMeaning(original, response), false, response);
	}
}

test('preserves negation through contractions, curly apostrophes and inability paraphrases', () => {
	accepts('I cant come because I am sick.', 'I cannot come. I am sick.');
	accepts('I can’t make it to the meeting.', 'I am unable to attend the meeting.');
	accepts("I can't attend.", 'I cannot attend.');
	accepts('I cannot attend.', 'I can not attend.');
	accepts("I won't send it.", 'I will not send it.');
	accepts('She never called.', 'She did not ever call.');
	accepts('No refund will be given.', 'A refund will not be given.');
});

test('rejects removed or added negation', () => {
	rejects('I can’t attend.', 'I can attend.');
	rejects('I cannot attend.', 'I can attend.');
	rejects('I can not attend.', 'I can attend.');
	rejects('I can attend.', "I can't attend.");
	rejects('I will send it.', "I won't send it.");
	rejects('I do not agree with this.', 'I agree with this.');
	rejects('She never called.', 'She called.');
	rejects('No refund will be given.', 'A refund will be given.');
});

test('preserves negated commitments without strengthening them into plain inability', () => {
	accepts('I can’t promise to attend.', 'I cannot guarantee that I will attend.');
	accepts('I cannot provide the report.', 'I am unable to provide the report.');
	rejects('I can’t promise to send the report by Friday.', 'I cannot send the report by Friday.');
	rejects('I cannot guarantee delivery by Friday.', 'I cannot deliver by Friday.');
	rejects('I cannot provide the report.', 'I cannot guarantee the report.');
	rejects('I can promise to send it.', 'I cannot promise to send it.');
});

test('rejects added urgency for future actions but allows past gratitude', () => {
	accepts('We will send it immediately.', 'We will send it promptly.');
	accepts('Thank you for resolving this so promptly.', 'Thank you for resolving this so promptly.');
	accepts('Thank you for resolving this.', 'Thank you for resolving this so promptly.');
	rejects('We will send the report.', 'We will send the report immediately.');
	rejects('We will send the report.', 'We will promptly send the report.');
	rejects('Please send the report.', 'Please send the report right away.');
	rejects('Send the report today.', 'Send the report immediately today.');
	rejects('We need the report.', 'We need the report as soon as possible.');
	rejects('We will send it immediately.', 'We will send it.');
});

test('rejects swapped actors, downgraded obligations and dropped conditions', () => {
	rejects('You must submit the form.', 'I must submit the form.', 'You should submit the form.');
	rejects('Tell Sam the meeting moved.', 'Hey Sam, the meeting moved.');
	rejects('I can call.', 'I’ll call.');
	rejects('I can call if you agree.', 'I can call.', 'I can call unless you agree.');
	accepts('I can call if you agree.', 'I can call provided that you agree.');
	accepts('Check if the files arrived.', 'Please check whether the files arrived.');
});

test('keeps individual requests and observations distinct from joint or personal claims', () => {
	rejects('Ask Lee to call.', 'Let’s ask Lee to call.');
	rejects('This schedule is unrealistic.', 'I believe the schedule is unrealistic.');
	accepts('Let us review it together.', 'Let’s review it together.');
	accepts('Ask Lee to call.', 'Could you ask Lee to call?');
});

test('keeps the subject when shortening a label or using a passive pronoun', () => {
	rejects('The budget for research is $400.', 'Budget: $400.');
	accepts('The budget for research is $400.', 'Research budget: $400.');
	rejects(
		'After you open the folder, the receipt must be copied.',
		'After opening the folder, it must be copied.',
	);
	accepts(
		'After you open the folder, the receipt must be copied.',
		'Open the folder and copy the receipt.',
	);
});

test('distinguishes equivalent negatives and durations from dropped limits', () => {
	accepts('The invoice is overdue by 8 days.', 'The invoice is 8 days past due.');
	accepts('Please confirm whether or not the report is ready.', 'Confirm if the report is ready.');
	accepts('Do not edit the file.', 'Please refrain from editing the file.');
	accepts('We cannot offer it at present.', 'We are currently unable to offer it.');
	rejects('We cannot offer it at present.', 'We cannot offer it.');
	rejects(
		'We cannot proceed until you sign the release.',
		'We cannot proceed until they sign the release.',
	);
	rejects('It is 8 days overdue.', 'It is 8 hours overdue.');
});

test('preserves explicit temporal relations to concrete deadlines', () => {
	accepts('Send it by Friday.', 'Please send it no later than Friday.');
	accepts('Please send it before Friday.', 'Please send it prior to Friday.');
	accepts('Send it before 5 pm on Wednesday.', 'Send it prior to 5 pm on Wednesday.');
	accepts('Send it on Friday.', 'Send it Friday.');
	accepts('Send it on or before Friday.', 'Send it by Friday.');
	rejects('Send it before the Friday meeting.', 'Send it after the Friday meeting.');
	rejects('Send it within five business days.', 'Send it after five business days.');
	rejects('Please send it before Friday.', 'Please send it by Friday.');
	rejects('Please send it by Friday.', 'Please send it before Friday.');
	rejects('Please send it before Friday.', 'Please send it Friday.');
	rejects('Please send it by Friday.', 'Please send it on Friday.');
	rejects('Please send it on Friday.', 'Please send it by Friday.');
	rejects('Send it before noon on Thursday.', 'Send it by noon on Thursday.');
	rejects('Send it before 5 pm.', 'Send it after 5 pm.');
	rejects('The draft is locked until Thursday.', 'The draft is locked on Thursday.');
});

test('does not overconstrain ordinary temporal rephrasing', () => {
	accepts(
		'Send the files to Sam before the meeting.',
		'Send the files to Sam ahead of the meeting.',
	);
	accepts('Send it to Ana.', 'Could you please send it to Ana?');
	accepts('Can you send it?', 'Please send it.');
	accepts('May I send it to you?', 'Can I send it to you?');
	rejects('The signing cannot occur before Friday.', 'The signing can occur only after Friday.');
});

test('keeps prerequisites without turning them into promises', () => {
	accepts(
		'We cannot ship until payment is received.',
		'We are unable to ship until we receive payment.',
	);
	rejects('We will not ship until Friday.', 'We will ship after Friday.');
	rejects('We cannot start until you sign.', 'We can start now.');
});

test('rejects not-until preconditions weakened to an unrelated action', () => {
	rejects('We will not ship until payment is confirmed.', 'We will ship after the meeting.');
	rejects('We cannot start until you sign the form.', 'We can start after the meeting.');
	rejects('We will not ship until payment is received.', 'We will ship until payment is received.');
});

test('preserves verbatim quoted text without mistaking contraction apostrophes for quotes', () => {
	accepts(
		'Legal wrote "do not forward the draft" to the team.',
		'Legal told the team, "do not forward the draft".',
	);
	accepts('She said "don’t send it yet" today.', 'She said "don\'t send it yet" today.');
	accepts("Maria's report is ready.", 'The report from Maria is ready.');
	accepts("I don't know Ana's address.", "I do not know Ana's address.");
	rejects(
		'Legal wrote "do not forward the draft" today.',
		'Legal wrote "do not share the draft" today.',
	);
	rejects("The note says 'delete old copies' today.", "The note says 'remove old copies' today.");
	rejects('She said "send it Friday" today.', 'She said "send it Monday" today.');
	rejects('Send it today.', 'Legal said "send it tomorrow" today.');
});
