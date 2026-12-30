import assert from 'node:assert/strict';
import { test } from 'node:test';
import bulletins from '../eval/bulletins.ts';
import chat from '../eval/chat.ts';
import community from '../eval/community.ts';
import engineering from '../eval/engineering.ts';
import everyday from '../eval/everyday.ts';
import type { Example } from '../eval/example.ts';
import independentRewrites from '../eval/independentRewrites.ts';
import mail from '../eval/mail.ts';
import publicMail from '../eval/publicMail.ts';
import rewrites from '../eval/rewrites.ts';
import stress from '../eval/stress.ts';
import technical from '../eval/technical.ts';
import workplace from '../eval/workplace.ts';

function normalize(text: string) {
	return text.toLowerCase().replaceAll('’', "'").replace(/\s+/g, ' ').trim();
}

test('independent scoring never repeats development examples or earlier cached corrections', () => {
	const seen = new Set<string>();
	function remember({ text, expected }: Example) {
		seen.add(normalize(text));
		if (expected) seen.add(normalize(expected));
	}
	for (const cases of [mail, chat, technical]) cases.forEach(remember);
	for (const group of [publicMail, rewrites, stress]) {
		for (const text of Object.values(group).flat()) remember({ text });
	}
	const cases: Example[] = [workplace, engineering, everyday, community].flat();
	cases.push(
		...Object.values(bulletins)
			.flat()
			.map((text) => ({ text })),
	);
	const errors = cases.filter(({ expected }) => expected !== undefined).length;
	assert(errors >= 200 && cases.length - errors >= 500);
	for (const selections of Object.values(independentRewrites)) {
		assert(selections.length >= 25);
		cases.push(...selections.map((text) => ({ text })));
	}
	for (const [index, example] of cases.entries()) {
		const { text, expected } = example;
		assert(
			text.trim() === text && text.length <= 1600 && text.split(/\s+/).length >= 4,
			`Invalid input ${index}`,
		);
		assert(!seen.has(normalize(text)), `Repeated input ${index}`);
		if (expected !== undefined) {
			assert(expected.trim() && normalize(expected) !== normalize(text), `No correction ${index}`);
			assert(!seen.has(normalize(expected)), `Repeated reference ${index}`);
		}
		remember(example);
	}
});
