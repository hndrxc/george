import assert from 'node:assert/strict';
import test from 'node:test';
import { isSafeRewrite } from '../src/rewriteSafety.ts';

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

test('accepts sentence-start imperatives followed by names or objects', () => {
	accepts('Send Ana the file.', 'Please send the file to Ana.');
	accepts('Tell Omar that the meeting moved.', 'Please tell Omar that the meeting moved.');
	accepts('Inform Sam about the file.', 'Kindly inform Sam about the file.');
	accepts('Confirm if Ana is ready.', 'Please confirm whether Ana is ready.');
	accepts('Make sure Ana receives it.', 'Please make sure that Ana receives it.');
	accepts('Pay $500 to Ana.', 'Please pay $500 to Ana.');
	accepts('Send 3 copies to Ana.', 'Please send 3 copies to Ana.');
	accepts('Will you send it?', 'Please send it.');
	accepts('Send it to Ana.', 'Please send it to Ana.');
});

test('accepts initial fragments with a running verb', () => {
	accepts('Running late today.', "Sorry, I'm running late today.");
	accepts('Working from home today.', 'I am working from home today.');
	accepts('Calling Ana today.', "I'm calling Ana today.");
	accepts('Waiting for Ana.', 'I am waiting for Ana.');
});

test('accepts straight submission, deadline, office and subject nouns in shortened messages', () => {
	accepts(
		'Please be advised that the deadline for submissions is March 14.',
		'Submission deadline is March 14.',
	);
	accepts('The submission deadline is Friday.', 'Deadline is Friday.');
	accepts(
		'I am writing to let you know that the office will be closed tomorrow.',
		'Office closed tomorrow.',
	);
	accepts('The deadline is Friday.', 'Deadline: Friday.');
	accepts('The subject is the meeting moved.', 'Subject: the meeting moved.');
});

test('accepts routine words added at a sentence start', () => {
	accepts('Send it to Ana.', 'Finally, please send it to Ana.');
	accepts('Send it to Ana.', 'Also, please send it to Ana.');
});

test('rejects changed people after a sentence-start imperative', () => {
	rejects('Send Ana the file.', 'Please send the file to Ben.');
	rejects('Tell Omar that Ana is ready.', 'Please tell Omar that Ben is ready.');
	rejects('Inform Sam about the file.', 'Kindly inform Ben about the file.');
	rejects('Confirm if Ana is ready.', 'Please confirm whether Ben is ready.');
	rejects('Make sure Ana receives it.', 'Please make sure that Ben receives it.');
});

test('rejects changed sentence-start people, pairs, acronyms and hyphenated names', () => {
	rejects('Xavier will send it.', 'Alice will send it.');
	rejects('Irving called this morning.', 'Sterling called this morning.');
	rejects('Will will call you.', 'He will call you.');
	rejects('Send Ana the files.', 'Send the files.');
	rejects('Send the files.', 'Send Ana the files.');
	rejects('Alice Smith will send it.', 'Bob Smith will send it.');
	rejects('Alice Smith sent it.', 'Bob Smith sent it.');
	rejects('Alice and Bob will send it.', 'Alice and Carol will send it.');
	rejects('NASA announced it.', 'FBI announced it.');
	rejects('Jean-Luc will send it.', 'Jean will send it.');
	rejects('José will send it.', 'Jose will send it.');
});

test('rejects changed people before pronouns and lowercase salutation names', () => {
	rejects('Alice, it is ready.', 'Bob, it is ready.');
	rejects('Ana your file is ready.', 'Ben your file is ready.');
	rejects('Mary will call you.', 'She will call you.');
	rejects('Hello Ana, send it.', 'Hello Ben, send it.');
	rejects('thanks ana for your help', 'thanks ben for your help');
});

test('rejects changed people in running-verb fragments', () => {
	rejects('Calling Ana today.', "I'm calling Ben today.");
	rejects('Waiting for Ana.', 'I am waiting for Ben.');
});
