import { isSafeOutput } from './filters.ts';
import { namedDate, preservesMeaning } from './rewriteMeaning.ts';
import { rewriteNames } from './rewriteNames.ts';

const wrapper =
	/^(?:here(?:['’]s| is| are) .{0,60}(?:version|rewrite|alternative)|i(?:['’]ve| have)? (?:rewritten|rephrased)|as an ai\b|you (?:could|can|might) (?:say|write)[: ,])|\b(?:rewrite|rewritten version|rephrased version|alternative|suggested text)\s*[:：]/iu;
const time = /(?<=\d\s?)[ap]\.?m\b/giu;
const quantity =
	/\b(?:zero|one|two|three|four|five|six|seven|eight|nine|ten|eleven|twelve|thirteen|fourteen|fifteen|sixteen|seventeen|eighteen|nineteen|twenty|thirty|forty|fifty|sixty|seventy|eighty|ninety|hundred|thousand|million|billion)\b/giu;
const predicateOne = /\b(?:is|was)\s+the\s+one(?=\s+(?:who|that|which)\b)/gi;

function facts(text: string) {
	const dates: string[] = [];
	const remainder = text
		.replace(namedDate, (match, index) => {
			if (/^(?:morning|afternoon|evening)$/i.test(match) && /good $/i.test(text.slice(0, index)))
				return ' ';
			const value = match.toLowerCase().replace(/\s+/g, ' ');
			dates.push(
				value.replace(
					/\b(jan|feb|mar|apr|jun|jul|aug|sep|oct|nov|dec|mon|tue|wed|thu|fri|sat|sun)\w*$/,
					'$1',
				),
			);
			return ' ';
		})
		.replace(time, (match) => {
			dates.push(match.toLowerCase().replace('.', ''));
			return ' ';
		});
	const quantities = text.replace(predicateOne, '').toLowerCase().match(quantity) ?? [];
	return [dates, rewriteNames(remainder), quantities];
}

export type RewriteSafetyOutcome =
	| 'protected'
	| 'wrapper'
	| 'dates'
	| 'names'
	| 'quantities'
	| 'meaning';

const factOutcomes: RewriteSafetyOutcome[] = ['dates', 'names', 'quantities'];

export function rewriteSafetyFailure(
	original: string,
	rewrite: string,
): RewriteSafetyOutcome | null {
	if (!isSafeOutput(original, rewrite)) return 'protected';
	if (wrapper.test(rewrite) && !wrapper.test(original)) return 'wrapper';
	const expected = facts(original);
	const actual = facts(rewrite);
	for (let i = 0; i < factOutcomes.length; i++) {
		if (
			actual[i].length !== expected[i].length ||
			actual[i].some((value, j) => value !== expected[i][j])
		)
			return factOutcomes[i];
	}
	return preservesMeaning(original, rewrite) ? null : 'meaning';
}

export function isSafeRewrite(original: string, rewrite: string): boolean {
	return rewriteSafetyFailure(original, rewrite) === null;
}
