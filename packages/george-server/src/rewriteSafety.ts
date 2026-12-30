import { isSafeOutput } from './filters.ts';

const wrapper =
	/^(?:here(?:['’]s| is| are) .{0,60}(?:version|rewrite|alternative)|i(?:['’]ve| have)? (?:rewritten|rephrased)|as an ai\b|you (?:could|can|might) (?:say|write)[: ,])|\b(?:rewrite|rewritten version|rephrased version|alternative|suggested text)\s*[:：]/iu;
const date =
	/\b(?:(?:next|last|this|coming|following)\s+)?(?:mon(?:day)?|tue(?:s|sday)?|wed(?:nesday)?|thu(?:r|rs|rsday)?|fri(?:day)?|sat(?:urday)?|sun(?:day)?|jan(?:uary)?|feb(?:ruary)?|mar(?:ch)?|apr(?:il)?|may(?!\s+(?:i|we|you|they|he|she|it)\b)|jun(?:e)?|jul(?:y)?|aug(?:ust)?|sep(?:t|tember)?|oct(?:ober)?|nov(?:ember)?|dec(?:ember)?|today|tomorrow|yesterday|tonight|ago|noon|midnight|weekend|week|month|year|morning|afternoon|evening|night)\b/giu;
const time = /(?<=\d\s?)[ap]\.?m\b/giu;
const quantity =
	/\b(?:zero|one|two|three|four|five|six|seven|eight|nine|ten|eleven|twelve|thirteen|fourteen|fifteen|sixteen|seventeen|eighteen|nineteen|twenty|thirty|forty|fifty|sixty|seventy|eighty|ninety|hundred|thousand|million|billion)\b/giu;
const opener =
	/^(?:a|an|and|are|as|at|be|before|by|but|can|could|dear|did|do|does|for|from|good|had|has|have|hello|here|hey|hi|how|if|in|is|it|just|kindly|let|may|might|must|my|no|now|on|our|please|shall|should|so|sorry|thank|thanks|that|the|there|these|this|to|was|we|well|were|what|when|where|who|why|will|would|yes|you|your)$/i;
const imperativeObject = /^\s+(?:a|an|all|any|it|me|my|our|that|the|these|this|those|us|your)\b/i;
const word = /[\p{L}\p{M}]+(?:[-'’][\p{L}\p{M}]+)*/gu;

function names(text: string): string[] {
	const result = [];
	for (const { 0: token, index } of text.matchAll(word)) {
		const name = token.replaceAll('’', "'").replace(/'s$/i, '');
		if (
			/^(?:I|you|he|she|we|they|it|that|there|let|who)(?:'\w+)?$|^(?:mr|ms|mrs|dr|prof)$/i.test(
				name,
			)
		)
			continue;
		const prefix = text.slice(0, index);
		const addressee =
			/\b(?:thanks|thank you|hello|hi|hey|dear),?\s+$/i.test(prefix) &&
			!opener.test(name) &&
			!/^(?:for|again|everyone|all|team|can|could|there)$/i.test(name);
		if (!addressee && !/\p{Lu}/u.test(name)) continue;
		if (
			!addressee &&
			/(?:^|[.!?\n])\s*$/u.test(prefix) &&
			(opener.test(name) || imperativeObject.test(text.slice(index + token.length)))
		)
			continue;
		result.push(name.toLowerCase());
	}
	return result;
}

function facts(text: string) {
	const dates: string[] = [];
	const remainder = text
		.replace(date, (match, index) => {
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
	return [dates, names(remainder), text.toLowerCase().match(quantity) ?? []];
}

export type RewriteSafetyOutcome = 'protected' | 'wrapper' | 'dates' | 'names' | 'quantities';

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
	return null;
}

export function isSafeRewrite(original: string, rewrite: string): boolean {
	return rewriteSafetyFailure(original, rewrite) === null;
}
