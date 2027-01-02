import assert from 'node:assert/strict';
import { test } from 'node:test';
import bulletins from '../eval/bulletins.ts';
import chat from '../eval/chat.ts';
import community from '../eval/community.ts';
import context from '../eval/context.ts';
import corrupted from '../eval/corrupted.ts';
import engineering from '../eval/engineering.ts';
import everyday from '../eval/everyday.ts';
import type { Example } from '../eval/example.ts';
import mail from '../eval/mail.ts';
import messy from '../eval/messy.ts';
import { correctionMetrics } from '../eval/metrics.ts';
import publicMail from '../eval/publicMail.ts';
import technical from '../eval/technical.ts';
import workplace from '../eval/workplace.ts';
import { wordDiff } from '../src/diff.ts';
import { isSafeCorrection } from '../src/filters.ts';

const hard: Example[] = [messy, context, corrupted].flat();
const normalize = (text: string) => text.toLowerCase().replaceAll('’', "'").trim();

test('hard inputs are unique and absent from the other benchmarks', () => {
	const seen = new Set(
		[
			...[mail, chat, technical, workplace, engineering, everyday, community]
				.flat()
				.map(({ text }) => text),
			...[publicMail, bulletins].flatMap((group) => Object.values(group).flat()),
		].map(normalize),
	);
	for (const { text } of hard) {
		assert(!seen.has(normalize(text)), `Repeated input: ${text}`);
		seen.add(normalize(text));
	}
});

test('hard references correct at least two separate places and pass the safety filters', () => {
	const errors = hard.filter(({ expected }) => expected);
	assert(errors.length >= 200 && hard.length - errors.length >= 40);
	const single: string[] = [];
	for (const { text, expected = '', accept = [] } of errors) {
		for (const reference of [expected, ...accept]) {
			assert.notEqual(normalize(reference), normalize(text));
		}
		assert(isSafeCorrection(text, expected), `Blocked reference: ${expected}`);
		const edits = wordDiff(text, expected);
		if (edits && edits.length < 2) single.push(text);
	}
	assert.deepEqual(single, []);
});

test('accepted alternatives count as exact', () => {
	const sample = { id: 'a', text: 'He run.', expected: 'He runs.', accept: ['He ran.'], ms: 1 };
	assert.equal(correctionMetrics([{ ...sample, corrected: 'He ran.' }]).exact, 1);
	assert.equal(correctionMetrics([{ ...sample, corrected: 'He runned.' }]).exact, 0);
});
