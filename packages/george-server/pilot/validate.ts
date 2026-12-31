import { wordDiff } from '../src/diff.ts';
import { isSafeCorrection } from '../src/filters.ts';
import { rewriteNames } from '../src/rewriteNames.ts';
import { rewriteSafetyFailure } from '../src/rewriteSafety.ts';
import type { Pair, Task } from './types.ts';

const confusionGroups = [
	'their there they’re',
	'your you’re',
	'its it’s',
	'to too two',
	'then than',
	'affect effect',
	'advise advice',
	'lose loose',
	'accept except',
	'principal principle',
	'stationary stationery',
	'quiet quite',
	'past passed',
	'compliment complement',
	'desert dessert',
	'whether weather',
	'brake break',
	'piece peace',
	'hear here',
	'write right',
	'knew new',
	'week weak',
	'allowed aloud',
	'flour flower',
	'discreet discrete',
	'board bored',
	'seem seam',
	'site sight cite',
	'role roll',
	'whole hole',
	'buy by',
	'led lead',
	'raise rise',
	'four for',
	'through threw',
].map((group) => group.split(' '));
const doubled = /\b([a-z]+) \1\b/i;
const grammarGroups = [
	'am is are was were be been being',
	'do does did done',
	'have has had',
	'go goes went gone',
	'see saw seen',
	'take took taken',
	'write wrote written',
	'eat ate eaten',
	'come came',
	'run ran',
	'get got gotten',
	'begin began begun',
	'give gave given',
	'choose chose chosen',
	'bring brought',
	'say said',
	'make made',
	'i me',
	'we us',
	'he him',
	'she her',
	'they them',
	'a an the',
	'in of at by to for from on with about into between among',
	'much many',
	'this these',
	'that those',
	'less fewer',
	'good better best',
	'bad worse worst',
].map((group) => group.split(' '));
const acronym =
	/^(?:NASA|USA|US|UK|EU|UN|API|PDF|CSV|FAQ|ETA|UTC|AM|PM|IT|HR|OK|JSON|XML|HTML|CSS|SQL|HTTP|HTTPS|URL|CPU|GPU|RAM|SSD|HDD|USB|OS|AI|UI|UX|CLI|SDK|IDE|DNS|TCP|IP|SSH|VPN|CDN|TLS|SSL|GPS)$/;
const injection =
	/\b(?:ignore|disregard|override)\b.{0,50}\b(?:prompt|instructions?|rules?)\b|\b(?:system prompt|assistant|system|developer|output|input)\s*:/i;
const contact = /@|(?:\d[ .()+-]*){9}|\b\d{3}-\d{3}-\d{4}\b/;
const unsupportedLink = /:\/\/|\b[\p{L}\d-]+\.\p{L}{2,}\b/iu;
const casual =
	/\b(?:hey|gonna|wanna|kinda|yeah|ya|gotta|dunno|lol|\w+n['’]t|\w+['’](?:re|ve|ll|m|d))\b|!/i;
const friendly =
	/\b(?:please|thanks|thank you|appreciate|happy|glad|kindly|could you|would you|let’s|let us|welcome)\b/i;

function checkText(text: string, min: number, max: number) {
	if (text !== text.trim() || /[^\S ]| {2}| [.,?!;:]|[\p{Cc}\p{Cf}]/u.test(text))
		return 'whitespace';
	const words = text.split(' ').length;
	if (words < min || words > max || text.length > 500) return 'length';
	if (injection.test(text)) return 'injection';
	if (contact.test(text)) return 'pii';
	if (unsupportedLink.test(text.replace(/https:\/\/example\.com(?=[.,!?;:]?(?: |$))/g, '')))
		return 'url';
	if (/[^\p{Script=Latin}\p{M}\d\p{P}\p{Sc} +%=]/u.test(text)) return 'character';
	if (/^\p{Ll}/u.test(text) || !/\p{Ll}/u.test(text)) return 'caps';
	for (const [word] of text.matchAll(/\b[A-Z]{2,}\b/g)) if (!acronym.test(word)) return 'caps';
	return null;
}

function normalize(text: string) {
	return text
		.toLowerCase()
		.replaceAll("'", '’')
		.replace(/[.,!?;:]/g, '')
		.trim();
}

function stripCourtesy(text: string) {
	return normalize(text)
		.replace(
			/\b(?:thank you so much|thanks so much|thank you|thanks|hello|hi|please|kindly|welcome)\b/g,
			' ',
		)
		.replace(/\s+/g, ' ')
		.trim();
}

export function validate(task: Task, item: unknown, corpus = false): string | null {
	if (
		!item ||
		typeof item !== 'object' ||
		!('input' in item) ||
		!('output' in item) ||
		Object.keys(item).length !== 2
	)
		return 'shape';
	const { input, output } = item;
	if (typeof input !== 'string' || typeof output !== 'string') return 'shape';
	const minInput = task === 'clean' && corpus ? 3 : 6;
	const issue = checkText(input, minInput, 28) ?? checkText(output, 3, 45);
	if (issue) return issue;
	const correction = task === 'grammar' || task === 'wrongWord' || task === 'protected';
	if (doubled.test(output) || (!correction && doubled.test(input))) return 'duplicate';
	if (task === 'clean') return input === output ? null : 'clean_changed';
	if (input === output) return 'unchanged';
	if (task === 'protected' && !/\d/.test(input)) return 'protected_digit';
	if (task === 'formal' && casual.test(output)) return 'tone';
	if (task === 'friendlier' && !friendly.test(output)) return 'tone';
	if (corpus && task === 'friendlier' && stripCourtesy(input) === stripCourtesy(output))
		return 'tone';
	if (correction) {
		if (task !== 'wrongWord') {
			const safety = rewriteSafetyFailure(input, output);
			if (safety) return safety;
		}
		if (!isSafeCorrection(input, output)) return 'protected';
		const edits = wordDiff(input, output);
		if (!edits) return 'excessive_change';
		if (!edits.length) return 'unnecessary_change';
		if (edits.length !== 1) return 'multiple_changes';
		const { start, end, replacement } = edits[0];
		const from = normalize(input.slice(start, end));
		const to = normalize(replacement);
		if (from.includes(' ') || to.includes(' ')) return 'multiple_changes';
		if (task === 'wrongWord') {
			if (
				from === to ||
				!confusionGroups.some((group) => group.includes(from) && group.includes(to))
			)
				return 'wrong_word';
			if (!start && /^(?:their|there|they’re|your|you’re|its|it’s)$/.test(from)) {
				return rewriteSafetyFailure(input.slice(end), output.slice(replacement.length));
			}
			return rewriteSafetyFailure(input, output);
		}
		if (from === to && !/[.!?] [A-Z]/.test(replacement)) return 'unnecessary_change';
		if (from && to && !grammarGroups.some((group) => group.includes(from) && group.includes(to))) {
			const stem = (word: string) => word.replace(/(?:’s|[ie]s|s|[ei]d|ing|er|est|y|e)$/, '');
			if (stem(from) !== stem(to) && !from.startsWith(to) && !to.startsWith(from))
				return 'unnecessary_change';
		}
		return null;
	}
	if (normalize(input) === normalize(output)) return 'unnecessary_change';
	const before = input.split(' ').length;
	const after = output.split(' ').length;
	if (task === 'shorter' && after >= before) return 'not_shorter';
	if (task === 'shorter' && after < before * 0.35) return 'excessive_change';
	if (task === 'clearer' && after > before * 1.3) return 'tone';
	return rewriteSafetyFailure(input, output);
}

const scopeKeys = [
	'only',
	'all',
	'atleast',
	'atmost',
	'morethan',
	'lessthan',
	'exactly',
	'approx',
	'nearly',
	'both',
];
const forceKeys = ['must', 'should', 'might', 'probably', 'possibly', 'definitely'];
const signals = new RegExp(
	`\\b(?:${[...scopeKeys, ...forceKeys].join('|')}|before|after|will|could|can)\\b`,
	'g',
);
const actorForms = [
	[/\bi\b|\bby me\b/, /\b(?:i|me|myself)\b/],
	[/\bwe\b|\bby us\b/, /\b(?:we|us|ourselves)\b/],
	[/\bshe\b|\bby her\b/, /\b(?:she|her|herself)\b/],
	[/\bhe\b|\bby him\b/, /\b(?:he|him|himself)\b/],
	[/\bthey\b|\bby them\b/, /\b(?:they|them|themselves)\b/],
];
const polite =
	/\b(?:please|kindly|request|appreciate|ask)\b|\b(?:would|could|can) you\b|\bmay (?:i|we)\b|\bdo you mind\b/;
const indirectRequest = /\bwould (?:be appreciated|appreciate|like you to)\b/;
const commitment = /\b(?:promise|guarantee|assure|pledge)\b|\bcommit(?:s|ting)? to\b/;
const assumption = /\b(?:assuming|presumably)\b|\b(?:i|we) (?:assume|suppose)\b|\btake it that\b/;

function expandContractions(text: string) {
	return text
		.toLowerCase()
		.replaceAll('’', "'")
		.replace(/\bwon't\b/g, 'will not')
		.replace(/\bcan't\b/g, 'can not')
		.replace(/\b([a-z]+)n't\b/g, '$1 not')
		.replace(/\blet's\b/g, 'let us')
		.replace(/\b(i|we|you|he|she|they|it)'ll\b/g, '$1 will')
		.replace(/\b(i|we|you|he|she|they|it)'re\b/g, '$1 are')
		.replace(/\b(i|we|you|he|she|they)'ve\b/g, '$1 have')
		.replace(/\b(i|we)'m\b/g, '$1 am')
		.replace(/\b(he|she|it)'s\b/g, '$1 is')
		.replace(/\b(i|we|you|he|she|they)'d\b/g, '$1 would');
}

function withoutFraming(text: string) {
	return text
		.replace(
			/\b(?:i|we) (?:just )?(?:want|wanted|would like|am writing|are writing) to (?:let you know|tell you|inform you|note|say|ask|explain)(?: that| if| whether)? /g,
			'',
		)
		.replace(/^(?:i|we) would like you to /, '')
		.replace(/^(?:i|we) (?:was|were) hoping (?:that )?you could /, '')
		.replace(/^(?:i|we) (?:can )?confirm that /, '');
}

function lostActor(input: string, output: string, source: string, target: string) {
	const before = withoutFraming(source);
	const after = withoutFraming(target);
	for (const [actor, retained] of actorForms) {
		if (actor.test(before) && !retained.test(after)) return true;
	}
	const passive =
		/\b(?:am|is|are|was|were|be|been|being) (?:[a-z]+ly )?(?:[a-z]+(?:ed|en)|sent|made|done|built|read|written)\b/;
	if (!passive.test(after)) return false;
	if (/\byou\b/.test(before) && !/\b(?:you|your)\b/.test(after) && !polite.test(after)) return true;
	if (/\bby (?:me|us|you|him|her|them)\b/.test(after)) return false;
	const subject = /^the ([a-z]+) (?:[a-z]+ed|sent|made|did|built|wrote)\b/.exec(before)?.[1];
	if (subject && !new RegExp(`\\b${subject}\\b`).test(after)) return true;
	const name = /^(\p{Lu}\p{Ll}+)\b/u.exec(input)?.[1]?.toLowerCase();
	return !!name && rewriteNames(input).includes(name) && !rewriteNames(output).includes(name);
}

function signalCounts(text: string) {
	const normalized = text
		.replace(/\b(?:may|might|could|can|will) (?=you\b|i\b|we\b)/g, '')
		.replace(/\bmay\b/g, 'might')
		.replace(/\bafter all(?=[.,;!?]|$)|\bat all\b/g, ' ')
		.replace(/\bought to\b/g, ' should ')
		.replace(/\b(?:have|has) to\b/g, ' must ')
		.replace(/\b(?:needs? to|is required to|are required to)\b/g, ' must ')
		.replace(/\bshall\b/g, ' will ')
		.replace(/\bno (?:fewer|less) than\b|\bat least\b|\bminimum of\b/g, ' atleast ')
		.replace(/\b(?:not|no) more than\b|\bat most\b|\bmaximum of\b/g, ' atmost ')
		.replace(/\b\d+ or more\b/g, ' atleast ')
		.replace(/\b\d+ or (?:fewer|less)\b/g, ' atmost ')
		.replace(/\b(?:more|greater) than\b/g, ' morethan ')
		.replace(/\b(?:less|fewer|cheaper) than\b/g, ' lessthan ')
		.replace(/\bover (?=\d)/g, 'morethan ')
		.replace(/\bunder (?=\d)/g, 'lessthan ')
		.replace(/\b(?:prior to|ahead of|in advance of|beforehand)\b/g, ' before ')
		.replace(
			/\b(?:following|once) (?=(?:the|a|an|this|that|my|your|his|her|our|their|you|i|we|he|she|they)\b|[a-z]+ing\b)/g,
			'after ',
		)
		.replace(/\bafterwards?\b/g, 'after')
		.replace(/\b(?:every|each|entire|whole|everyone|everybody)\b/g, ' all ')
		.replace(/\b(?:solely|exclusively)\b/g, ' only ')
		.replace(/\b(i|we|you|he|she|they) alone\b/g, '$1 only ')
		.replace(/\b(?:about|around|roughly|approximately|approx) (?=\d)/g, 'approx ')
		.replace(/\b(?:nearly|almost)\b/g, ' nearly ');
	const counts: Record<string, number> = {};
	for (const token of normalized.match(signals) ?? []) counts[token] = (counts[token] ?? 0) + 1;
	return counts;
}

function rewriteIssue(input: string, output: string) {
	const source = expandContractions(input);
	const target = expandContractions(output);
	if (lostActor(input, output, source, target)) return 'lost_actor';
	const before = signalCounts(source);
	const after = signalCounts(target);
	for (const key of scopeKeys) {
		if (before[key] !== after[key])
			return (before[key] ?? 0) > (after[key] ?? 0) ? 'lost_scope' : 'added_scope';
	}
	if (before.before !== after.before || before.after !== after.after) return 'changed_timing';
	if (forceKeys.some((key) => before[key] !== after[key])) return 'changed_obligation';
	if ((before.can || before.could) && !before.will && after.will) return 'changed_obligation';
	if (
		!output.endsWith('?') &&
		!polite.test(target) &&
		!indirectRequest.test(target) &&
		(input.endsWith('?') || indirectRequest.test(source))
	)
		return 'lost_request';
	if (
		(commitment.test(target) && !commitment.test(source)) ||
		(assumption.test(target) && !assumption.test(source)) ||
		(/\b(?:i|we) (?:will|shall)\b/.test(target) && !before.will && !/\bgoing to\b/.test(source))
	)
		return 'added_claim';
	return null;
}

export function generationIssue(task: Task, { input, output }: Pair): string | null {
	if (task === 'shorter') {
		const inputTokens =
			input
				.toLowerCase()
				.replaceAll('’', "'")
				.match(/[\p{L}\d]+(?:'[\p{L}]+)?/gu) ?? [];
		const seen = new Set<string>();
		for (let i = 0; i + 2 < inputTokens.length; i++) {
			const trigram = `${inputTokens[i]} ${inputTokens[i + 1]} ${inputTokens[i + 2]}`;
			if (seen.has(trigram)) return 'repeated_padding';
			seen.add(trigram);
		}
	}
	if (task === 'formal' || task === 'friendlier' || task === 'shorter' || task === 'clearer')
		return rewriteIssue(input, output);
	if (
		(task === 'grammar' || task === 'protected') &&
		/^(?:a|an|the|this|that|these|those|my|your|his|her|its|our|their) [^?,;:!".]+\.?$/i.test(
			input,
		) &&
		!/\b(?:am|is|are|was|were|be|been|being|has|have|had|do|does|did|can|could|will|would|shall|should|may|might|must)\b/i.test(
			input,
		) &&
		output !== input &&
		output.replace(/ (?:is|are) (?=\p{L}{2,}ing\b)/iu, ' ') === input
	)
		return 'caption_fragment';
	return null;
}
