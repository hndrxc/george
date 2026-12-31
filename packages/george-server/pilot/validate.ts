import { wordDiff } from '../src/diff.ts';
import { isSafeCorrection } from '../src/filters.ts';
import { rewriteSafetyFailure } from '../src/rewriteSafety.ts';
import type { Task } from './types.ts';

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
