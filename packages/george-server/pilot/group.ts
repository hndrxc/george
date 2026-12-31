import { signature } from './duplicates.ts';
import type { Row } from './types.ts';

export const groupRuleVersion = 'group-v2';

const stopWords = new Set(
	(
		'a an the i you he she it we they me him her us them my mine your yours his hers its our ours ' +
		'their theirs this that these those there here who whom whose which what when where why how ' +
		'myself yourself himself herself itself ourselves themselves ' +
		'am is are was were be been being have has had do does did will would can could shall should may might must ought ' +
		'and or but if then else of at by for with to from in on about into over under after before between through during without within against along across behind beyond plus except until per via as than so because although though while unless whereas whether either neither both nor not no ' +
		'dont cant wont isnt arent wasnt werent havent hasnt didnt doesnt mustnt shouldnt wouldnt couldnt ' +
		'dear hello hi hey please thank thanks kindly regards sincerely cheers greetings welcome ' +
		'very so too just also still already really quite rather perhaps maybe actually basically simply'
	).split(' '),
);

type SideInfo = {
	row: number;
	plain: string;
	masked: string;
	tokens: string[];
	content: string[];
	contentSet: Set<string>;
	trigrams: Set<string>;
};

function sharedContent(a: SideInfo, b: SideInfo): number {
	if (a.content.length > b.content.length) return sharedContent(b, a);
	let shared = 0;
	for (const token of a.content) if (b.contentSet.has(token)) shared++;
	return shared;
}

function sameFrame(a: string[], b: string[]) {
	if (a.length !== b.length) return false;
	let edits = a.length < 10 ? 1 : 2;
	for (let i = 0; i < a.length; i++) {
		if (a[i] !== b[i] && --edits < 0) return false;
	}
	return true;
}

function near(a: SideInfo, b: SideInfo): boolean {
	const shared = sharedContent(a, b);
	if (shared < 2) return false;
	const total = a.content.length + b.content.length;
	if (shared * 10 >= total * 3 && (shared >= 6 || sameFrame(a.tokens, b.tokens))) return true;
	if (shared >= 3 && shared * 8 >= total * 3) return true;
	const smaller = Math.min(a.content.length, b.content.length);
	if (shared < 4 || shared * 5 < total || shared * 5 < smaller * 4) return false;
	const [first, second] =
		a.trigrams.size <= b.trigrams.size ? [a.trigrams, b.trigrams] : [b.trigrams, a.trigrams];
	for (const gram of first) if (second.has(gram)) return true;
	return false;
}

function prefixLength(size: number): number {
	const needed = Math.max(2, Math.ceil((size * 3) / 7));
	return size - Math.min(size, needed) + 1;
}

export function groupPairs(rows: readonly Row[]): Map<string, string> {
	const parent = rows.map((_, index) => index);
	const find = (index: number): number => {
		let root = index;
		while (parent[root] !== root) root = parent[root];
		while (parent[index] !== root) {
			const next = parent[index];
			parent[index] = root;
			index = next;
		}
		return root;
	};
	const union = (a: number, b: number): void => {
		const ra = find(a);
		const rb = find(b);
		if (ra === rb) return;
		if (rows[ra].id < rows[rb].id) parent[rb] = ra;
		else parent[ra] = rb;
	};

	const sides: SideInfo[] = [];
	rows.forEach((row, rowIndex) => {
		const texts = row.input === row.output ? [row.input] : [row.input, row.output];
		for (const text of texts) {
			const side = signature(text);
			if (!side.size) continue;
			const sequence = side.tokens.filter(
				(token) => token !== '#' && token !== '@' && !stopWords.has(token),
			);
			const trigrams = new Set<string>();
			for (let start = 0; start + 3 <= sequence.length; start++) {
				trigrams.add(sequence.slice(start, start + 3).join(' '));
			}
			const contentSet = new Set(sequence);
			sides.push({
				row: rowIndex,
				plain: side.plain,
				masked: side.masked,
				tokens: side.tokens,
				content: [...contentSet],
				contentSet,
				trigrams,
			});
		}
	});

	const documentFrequency = new Map<string, number>();
	for (const side of sides) {
		for (const token of side.content) {
			documentFrequency.set(token, (documentFrequency.get(token) ?? 0) + 1);
		}
	}
	for (const side of sides) {
		side.content.sort((a, b) => {
			const byFrequency = (documentFrequency.get(a) ?? 0) - (documentFrequency.get(b) ?? 0);
			if (byFrequency !== 0) return byFrequency;
			return a < b ? -1 : a > b ? 1 : 0;
		});
	}

	for (const key of ['plain', 'masked'] as const) {
		const firstByKey = new Map<string, number>();
		for (const side of sides) {
			const first = firstByKey.get(side[key]);
			if (first === undefined) firstByKey.set(side[key], side.row);
			else union(first, side.row);
		}
	}

	const prefixIndex = new Map<string, number[]>();
	const trigramIndex = new Map<string, number[]>();
	const seen = new Uint32Array(sides.length);
	function link(index: Map<string, number[]>, key: string, current: number) {
		const list = index.get(key);
		if (!list) {
			index.set(key, [current]);
			return;
		}
		const side = sides[current];
		for (const candidate of list) {
			if (seen[candidate] === current) continue;
			seen[candidate] = current;
			const other = sides[candidate];
			if (find(other.row) !== find(side.row) && near(other, side)) union(other.row, side.row);
		}
		list.push(current);
	}
	sides.forEach((side, i) => {
		if (side.content.length < 2) return;
		const limit = prefixLength(side.content.length);
		for (let j = 0; j < limit; j++) link(prefixIndex, side.content[j], i);
		for (const gram of side.trigrams) link(trigramIndex, gram, i);
	});

	const result = new Map<string, string>();
	for (const [index, row] of rows.entries()) result.set(row.id, rows[find(index)].id);
	return result;
}
