const email =
	/(?<![\p{L}\p{M}\p{N}.!#$%&'*+/=?^_`{|}’~-])[\p{L}\p{M}\p{N}.!#$%&'*+/=?^_`{|}’~-]+@[\p{L}\p{M}\p{N}_-]+(?:\.[\p{L}\p{M}\p{N}_-]+)*/u;
const mention = /@[\p{L}\p{M}\p{N}_]+(?:[.-][\p{L}\p{M}\p{N}_]+)*/u;
const url =
	/(?:(?<![a-z0-9+.-])[a-z][a-z0-9+.-]*:\/\/|(?<![\p{L}\p{N}_.-])(?:[\p{L}\p{N}_-]+\.)+\p{L}{2,})(?:[^\s<>\p{Quotation_Mark}`()[\]{}]|\([^\s()]*\)|\[[^\s[\]]*\])*(?<![.,!?;:])/iu;
const number =
	/(?:\p{Sc}[+−-]?|[+−-]\p{Sc}?)?\.?\p{N}+(?:[.,:/_'’–−\u00a0\u202f-]\p{N}+)*(?:e[+−-]?\p{N}+)?[%‰\p{Sc}]?/iu;
const quote = /(?!(?<=[\p{L}\p{M}])['’](?=[\p{L}\p{M}]))[\p{Quotation_Mark}`]/u;
const emoji =
	/[\p{Extended_Pictographic}\p{Emoji_Modifier}\p{Regional_Indicator}]|\u200d|\ufe0f|\u20e3/u;
const lineBreak = /[\r\n\v\f\u0085\u2028\u2029]/;
const sentenceBreak = /(?<=[.!?…])[ \t]+(?=[\p{L}([])/u;

const preamble =
	/^\s*(?:sure|certainly|of course|absolutely|ok(?:ay)?|here you go|as requested|i(?:['’]ve| have)? (?:corrected|changed|fixed|edited|revised))\b/iu;
const introduction =
	/^\s*(?:here(?:['’]s| is| are) (?:a |the |your )?(?:corrected|revised|fixed|improved|edited|sentence|correction|result)|(?:the |your )?(?:correct(?:ed)?|revised|fixed|improved|edited) (?:sentence|text|version))\b/iu;
const label =
	/\b(?:correction|corrected|revision|revised|fixed|answer|result|output|sentence|previous|suggestion|explanation|reason|note|changes?(?: made)?)\s*[:：—-]/iu;
const commentary =
	/\b(?:no (?:grammatical )?(?:changes?|edits?|corrections?|errors?|mistakes?)|(?:sentence|text) is (?:already )?(?:grammatically )?correct|hope this helps|let me know if you)\b/iu;
const markup = /^\s*(?:[-*#>]\s|\*\*|__|[<{[])/u;

const coreTokens = [
	email,
	url,
	mention,
	number,
	quote,
	emoji,
	lineBreak,
	preamble,
	introduction,
	label,
	commentary,
	markup,
];
const protectedTokens = new RegExp(coreTokens.map((pattern) => pattern.source).join('|'), 'giu');
const sentenceBreaks = new RegExp(sentenceBreak.source, 'gu');

function sameProtectedSequence(original: string, corrected: string, tokens: RegExp): boolean {
	const expected = original.matchAll(tokens);
	for (const [value] of corrected.matchAll(tokens)) {
		if (expected.next().value?.[0] !== value) return false;
	}
	return expected.next().done === true;
}

function isSafeSentenceSplit(original: string, corrected: string): boolean {
	if (sentenceBreak.test(original)) return false;
	const breaks = [...corrected.matchAll(sentenceBreaks)];
	if (breaks.length !== 1) return false;
	const at = breaks[0].index;
	const clause = corrected.slice(at);
	if (!/^[ \t]+\p{Lu}/u.test(clause)) return false;
	const boundary = /[\p{L}\p{N}]+$/u.exec(corrected.slice(0, at - 1));
	if (!boundary) return false;
	const normalize = (text: string) =>
		text
			.replaceAll('’', "'")
			.replace(/[.!?]$/, '')
			.toLowerCase();
	const tail = normalize(clause);
	const source = normalize(original);
	if (!source.endsWith(tail)) return false;
	const prefix = source.slice(0, -tail.length).replace(/[,;:]$/, '');
	return /[\p{L}\p{N}]+$/u.exec(prefix)?.[0] === boundary[0].toLowerCase();
}

export function isSafeOutput(original: string, corrected: string): boolean {
	const status =
		/^\s*(?:null|none|n\/a|unchanged|ok|done|looks good(?: as is)?|(?:already )?correct(?: as is)?)[.!]?\s*$/i;
	if (!/\p{L}/u.test(corrected) || status.test(corrected)) {
		return false;
	}

	return sameProtectedSequence(original, corrected, protectedTokens);
}

export function isSafeCorrection(original: string, corrected: string): boolean {
	return (
		isSafeOutput(original, corrected) &&
		(sameProtectedSequence(original, corrected, sentenceBreaks) ||
			isSafeSentenceSplit(original, corrected))
	);
}
