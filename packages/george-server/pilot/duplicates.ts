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

export type Signature = {
	plain: string;
	masked: string;
	tokens: string[];
	size: number;
	counts: Map<string, number>;
};
export function signature(text: string): Signature {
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
	return { plain, masked: ` ${words.join(' ')} `, tokens: words, size: words.length, counts };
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
type Pool = {
	signatures: Signature[];
	plain: Set<string>;
	masked: Set<string>;
	tokens: Map<string, number[]>;
	grams: Map<string, number[]>;
};

function addToPool(pool: Pool, entry: Signature) {
	if (!entry.size) return;
	const id = pool.signatures.length;
	pool.signatures.push(entry);
	pool.plain.add(entry.plain);
	pool.masked.add(entry.masked);
	for (const token of entry.counts.keys()) {
		const list = pool.tokens.get(token);
		if (list) list.push(id);
		else pool.tokens.set(token, [id]);
	}
	if (entry.size >= 10) {
		const seen = new Set<string>();
		for (let start = 0; start + 10 <= entry.size; start++) {
			const gram = entry.tokens.slice(start, start + 10).join(' ');
			if (seen.has(gram)) continue;
			seen.add(gram);
			const list = pool.grams.get(gram);
			if (list) list.push(id);
			else pool.grams.set(gram, [id]);
		}
	}
}

function matches(pool: Pool, probe: Signature) {
	if (!probe.size) return false;
	if (pool.plain.has(probe.plain) || pool.masked.has(probe.masked)) return true;
	if (probe.size < 8) return false;
	const candidates = new Set<number>();
	if (probe.size >= 10) {
		const seen = new Set<string>();
		for (let start = 0; start + 10 <= probe.size; start++) {
			const gram = probe.tokens.slice(start, start + 10).join(' ');
			if (seen.has(gram)) continue;
			seen.add(gram);
			const list = pool.grams.get(gram);
			if (list) for (const id of list) candidates.add(id);
		}
		for (const id of candidates) if (near(probe, pool.signatures[id])) return true;
		candidates.clear();
	}
	const tokens = [...probe.counts.keys()].sort(
		(a, b) => (pool.tokens.get(a)?.length ?? 0) - (pool.tokens.get(b)?.length ?? 0),
	);
	let processed = 0;
	for (const token of tokens) {
		processed += probe.counts.get(token) ?? 0;
		const list = pool.tokens.get(token);
		if (list) for (const id of list) candidates.add(id);
		if (processed * 3 > probe.size) break;
	}
	for (const id of candidates) if (near(probe, pool.signatures[id])) return true;
	return false;
}

const benchmark: Pool = {
	signatures: [],
	plain: new Set(),
	masked: new Set(),
	tokens: new Map(),
	grams: new Map(),
};
for (const text of references) if (text) addToPool(benchmark, signature(text));

export function createDeduplicator() {
	const accepted: Pool = {
		signatures: [],
		plain: new Set(),
		masked: new Set(),
		tokens: new Map(),
		grams: new Map(),
	};
	return ({ input, output }: Candidate): 'benchmark' | 'duplicate' | null => {
		const sides = input === output ? [signature(input)] : [signature(input), signature(output)];
		if (sides.some((side) => matches(benchmark, side))) return 'benchmark';
		if (sides.some((side) => matches(accepted, side))) return 'duplicate';
		for (const side of sides) addToPool(accepted, side);
		return null;
	};
}
