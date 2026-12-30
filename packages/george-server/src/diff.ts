import type { Edit } from './types.ts';

const segmenter = new Intl.Segmenter('en', { granularity: 'word' });

type Token = { key: string; index: number; cost: number };

function tokenize(text: string, wordCost: number): Token[] {
	const tokens: Token[] = [];
	for (const { segment, index, isWordLike } of segmenter.segment(text)) {
		if (segment.length > 1 && /^\s+$/u.test(segment)) {
			for (let i = 0; i < segment.length; i++) {
				tokens.push({ key: segment[i], index: index + i, cost: 1 });
			}
		} else {
			tokens.push({
				index,
				cost: isWordLike ? wordCost : 1,
				key: segment.replaceAll('’', "'"),
			});
		}
	}
	return tokens;
}

function words(tokens: Token[], start: number, end: number): number {
	let count = 0;
	for (let i = start; i < end; i++) {
		if (tokens[i].cost > 1) count++;
	}
	return count;
}

export function wordDiff(original: string, corrected: string): Edit[] | null {
	if (original === corrected) return [];

	const wordCost = original.length + corrected.length + 1;
	const a = tokenize(original, wordCost);
	const b = tokenize(corrected, wordCost);
	const budget = Math.max(2, Math.floor((3 * words(a, 0, a.length)) / 10));
	const edits: Edit[] = [];
	let changes = 0;

	function replace(a0: number, a1: number, b0: number, b1: number) {
		if (a0 === a1 && b0 === b1) return;
		changes += Math.max(words(a, a0, a1), words(b, b0, b1));
		const start = a[a0]?.index ?? original.length;
		const end = a[a1]?.index ?? original.length;
		const replacement = corrected.slice(b[b0]?.index ?? corrected.length, b[b1]?.index);
		const previous = edits.at(-1);
		if (
			previous &&
			/^[.!?]$/.test(previous.replacement) &&
			previous.end + 1 === start &&
			original[previous.end] === ' ' &&
			/^\p{Lu}/u.test(replacement) &&
			original.slice(start, end) === replacement.toLowerCase()
		) {
			previous.end = end;
			previous.replacement += ` ${replacement}`;
			return;
		}
		if (previous && previous.end === start) {
			previous.end = end;
			previous.replacement += replacement;
		} else {
			edits.push({ start, end, replacement });
		}
	}

	const forward = new Uint32Array(b.length + 1);
	const backward = new Uint32Array(b.length + 1);

	function distances(
		row: Uint32Array,
		from: number,
		to: number,
		start: number,
		end: number,
		step: 1 | -1,
	) {
		const offset = step === 1 ? 0 : -1;
		row[start] = 0;
		for (let j = start; j !== end; j += step) {
			row[j + step] = row[j] + b[j + offset].cost;
		}
		for (let i = from; i !== to; i += step) {
			const left = a[i + offset];
			let diagonal = row[start];
			row[start] += left.cost;
			for (let j = start; j !== end; j += step) {
				const right = b[j + offset];
				const above = row[j + step];
				row[j + step] =
					left.key === right.key
						? diagonal
						: Math.min(
								above + left.cost,
								row[j] + right.cost,
								diagonal + Math.max(left.cost, right.cost),
							);
				diagonal = above;
			}
		}
	}

	function align(a0: number, a1: number, b0: number, b1: number) {
		while (a0 < a1 && b0 < b1 && a[a0].key === b[b0].key) {
			a0++;
			b0++;
		}
		while (a0 < a1 && b0 < b1 && a[a1 - 1].key === b[b1 - 1].key) {
			a1--;
			b1--;
		}
		if (a0 === a1 || b0 === b1) {
			replace(a0, a1, b0, b1);
			return;
		}
		if (a1 - a0 === 1) {
			for (let j = b0; j < b1; j++) {
				if (a[a0].key === b[j].key) {
					replace(a0, a0, b0, j);
					replace(a1, a1, j + 1, b1);
					return;
				}
			}
			replace(a0, a1, b0, b1);
			return;
		}

		const middle = Math.floor((a0 + a1) / 2);
		distances(forward, a0, middle, b0, b1, 1);
		distances(backward, a1, middle, b1, b0, -1);
		let split = b0;
		for (let j = b0 + 1; j <= b1; j++) {
			if (forward[j] + backward[j] < forward[split] + backward[split]) split = j;
		}
		align(a0, middle, b0, split);
		align(middle, a1, split, b1);
	}

	align(0, a.length, 0, b.length);
	return changes > budget ? null : edits;
}
