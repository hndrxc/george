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
import type { Candidate } from './types.ts';

const quantities =
	/\d|^(?:zero|one|two|three|four|five|six|seven|eight|nine|ten|eleven|twelve|dozen|\w+teen|twenty|thirty|forty|fifty|sixty|seventy|eighty|ninety|hundred|thousand|million|billion)$/;

type Signature = { plain: string; masked: string; size: number; counts: Map<string, number> };
function signature(text: string): Signature {
	const words =
		text
			.normalize('NFKC')
			.replace(/(?<=\d),(?=\d)|['’]/g, '')
			.match(/[\p{L}\p{N}]+/gu) ?? [];
	const plain = words.join(' ').toLowerCase();
	const counts = new Map<string, number>();
	for (const [index, word] of words.entries()) {
		const lower = word.toLowerCase();
		const token = quantities.test(lower)
			? '#'
			: index > 0 && word !== 'I' && /^\p{Lu}/u.test(word)
				? '@'
				: lower;
		words[index] = token;
		counts.set(token, (counts.get(token) ?? 0) + 1);
	}
	return { plain, masked: ` ${words.join(' ')} `, size: words.length, counts };
}

function near(a: Signature, b: Signature) {
	const min = Math.min(a.size, b.size);
	if (min < 8) return false;
	if (min >= 10 && (a.masked.includes(b.masked) || b.masked.includes(a.masked))) return true;
	const needed = (a.size + b.size) * (min >= 10 ? 0.4 : 0.425);
	if (min < needed) return false;
	let shared = 0;
	for (const [word, count] of a.counts) shared += Math.min(count, b.counts.get(word) ?? 0);
	return shared >= needed;
}

const examples: Example[] = [
	...chat,
	...mail,
	...technical,
	...workplace,
	...engineering,
	...everyday,
	...community,
];
const references = new Set([
	...examples.flatMap(({ text, expected, before }) => [text, expected, before]),
	...[rewrites, independentRewrites, stress, publicMail, bulletins].flatMap((group) =>
		Object.values(group).flat(),
	),
]);
const benchmark = Array.from(references)
	.filter((text): text is string => Boolean(text))
	.map(signature);

export function createDeduplicator() {
	const accepted: Signature[] = [];
	return ({ input, output }: Candidate): 'benchmark' | 'duplicate' | null => {
		const sides = input === output ? [signature(input)] : [signature(input), signature(output)];
		const matches = (pool: Signature[]) =>
			sides.some(
				(a) =>
					a.size && pool.some((b) => a.plain === b.plain || a.masked === b.masked || near(a, b)),
			);
		if (matches(benchmark)) return 'benchmark';
		if (matches(accepted)) return 'duplicate';
		accepted.push(...sides);
		return null;
	};
}
