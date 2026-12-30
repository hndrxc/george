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

const protectedTokens = new RegExp(
	[
		email,
		url,
		mention,
		number,
		quote,
		emoji,
		lineBreak,
		sentenceBreak,
		preamble,
		introduction,
		label,
		commentary,
		markup,
	]
		.map((pattern) => pattern.source)
		.join('|'),
	'giu',
);

export function isSafeCorrection(original: string, corrected: string): boolean {
	const status =
		/^\s*(?:null|none|n\/a|unchanged|ok|done|looks good(?: as is)?|(?:already )?correct(?: as is)?)[.!]?\s*$/i;
	if (!/\p{L}/u.test(corrected) || status.test(corrected)) {
		return false;
	}

	const expected = original.matchAll(protectedTokens);
	for (const [value] of corrected.matchAll(protectedTokens)) {
		if (expected.next().value?.[0] !== value) return false;
	}
	return expected.next().done === true;
}
