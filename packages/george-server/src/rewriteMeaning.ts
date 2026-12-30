export const namedDate =
	/\b(?:(?:next|last|this|coming|following)\s+)?(?:mon(?:day)?|tue(?:s|sday)?|wed(?:nesday)?|thu(?:r|rs|rsday)?|fri(?:day)?|sat(?:urday)?|sun(?:day)?|jan(?:uary)?|feb(?:ruary)?|mar(?:ch)?|apr(?:il)?|may(?!\s+(?:i|we|you|they|he|she|it)\b)|jun(?:e)?|jul(?:y)?|aug(?:ust)?|sep(?:t|tember)?|oct(?:ober)?|nov(?:ember)?|dec(?:ember)?|today|tomorrow|yesterday|tonight|ago|noon|midnight|weekend|week|month|year|morning|afternoon|evening|night)\b/giu;

const temporal = new RegExp(
	`${namedDate.source}|\\b\\d+(?::\\d+|/\\d+|\\s*[ap]\\.?m\\b)|\\b(?:\\d+|[a-z]+)\\s+((?:(?:working|business)\\s+)?(?:minutes?|hours?|days?|weeks?|months?|years?))\\b`,
	'giu',
);
const relation = /\b(before|after|by|until|past|within)\s+(?:the\s+)?$/;
const obligation =
	/\b(i|we|you|he|she|they) (must|should|might|can|cannot|will|would|could|shall)\b/;
const addressed = /^(?:Hi|Hello|Hey|Dear),?\s+(?!There\b|Team\b|Everyone\b)\p{Lu}/u;
const jointRequest = /\blet(?:['’]s| us(?! know\b))\b/i;
const personalClaim =
	/\bi (?:understand|believe|know|think|feel|assume|realize|promise|guarantee)\b/i;
const newClaims = [addressed, jointRequest, personalClaim];
const passivePronoun =
	/\b(?:it|they|this|that) (?:should|must|will|may|can|could) be (\p{L}+)\b/giu;
const passiveSubject =
	/\b(?:the|a|an|your|our|my) (\p{L}+) (?:should|must|will|may|can|could) be (\p{L}+)\b/giu;
const quote =
	/"([^"\n]+)"|“([^”\n]+)”|(?<![\p{L}\p{M}])['‘]([^'’\n]+(?:['’](?=\p{L})[^'’\n]+)*)['’](?![\p{L}\p{M}])/gu;
const negative =
	/\b(?:not|cannot|cant|wont|dont|never|no|nothing|none|nobody|unable|unavailable|impossible|refrain from|hold off on)\b/g;
const temporary =
	/\b(?:at (?:this|the present) (?:time|point(?: in time)?)|at present|currently|for (?:now|the time being)|right now)\b/;
const hedged =
	/\b(?:not|cannot|unable|impossible|cant)\b[^.,;!?]{0,35}\b(?:promise|guarantee|assure|commit|pledge)\b/g;
const urgency =
	/\b(?:immediately|promptly|urgently|asap|right away|straight away|as soon as possible|soon(?! as\b)|without delay)\b/g;

function quotations(text: string) {
	return Array.from(text.matchAll(quote), (match) =>
		(match[1] ?? match[2] ?? match[3]).replaceAll('’', "'").replace(/[.,]$/, ''),
	);
}

function constraints(text: string) {
	const normalized = text
		.replaceAll('’', "'")
		.replace(/\bcan(?:'t| not)\b/g, 'cannot')
		.replace(/\bwon't\b/g, 'will not')
		.replace(/n't\b/g, ' not')
		.replace(/\b(?:(?:no|not) later than|on or before)\b/g, 'by')
		.replace(/\b(?:provided that|as long as|on condition that)\b/g, 'if')
		.replace(/\b(ask|confirm|check|see|know|wondering) if\b/g, '$1 whether')
		.replace(/\bwhether or not\b/g, 'whether')
		.replace(/\b(i|we|they|you|she|he)'ll\b/g, '$1 will')
		.replace(/\b(?:prior to|ahead of)\b/g, 'before')
		.replace(/\bbeyond\b/g, 'past')
		.replace(/\b(?:til|till)\b/g, 'until');
	const deadlines = Array.from(normalized.matchAll(temporal), (match) => {
		const boundary = relation.exec(normalized.slice(0, match.index))?.[1] ?? '';
		const duration = match[1];
		if (!duration) return boundary;
		return `${boundary === 'by' ? '' : boundary}:${duration}`;
	});
	const action = normalized.replace(/\bthanks?(?: you)? for [^,;.?!]*/g, '');
	return {
		deadlines,
		negatives: normalized.match(negative)?.length ?? 0,
		hedges: normalized.match(hedged)?.length ?? 0,
		conditions: normalized.match(/\b(?:until|if|unless)(?: (?:you|he|she|they))?\b/g) ?? [],
		temporary: temporary.test(normalized),
		obligation: obligation.exec(normalized),
		urgent: action.match(urgency)?.length ?? 0,
	};
}

function dropsSubject(original: string, rewrite: string) {
	const label = /^(\p{L}+):/u.exec(rewrite)?.[1];
	if (label) {
		for (const [, noun, qualifier] of original.matchAll(
			/\b(\p{L}+) (?:of|for|about) (\p{L}+)/giu,
		)) {
			if (label === noun && !rewrite.includes(qualifier)) return true;
		}
	}
	for (const [, action] of rewrite.matchAll(passivePronoun)) {
		for (const [, subject, verb] of original.matchAll(passiveSubject)) {
			if (verb === action && !rewrite.includes(subject)) return true;
		}
	}
	return false;
}

function same(left: string[], right: string[]) {
	return left.length === right.length && left.every((entry, i) => entry === right[i]);
}

export function preservesMeaning(original: string, rewrite: string): boolean {
	for (const cue of newClaims) {
		if (cue.test(rewrite) && !cue.test(original)) return false;
	}
	if (!same(quotations(original), quotations(rewrite))) return false;
	const source = original.toLowerCase();
	const suggestion = rewrite.toLowerCase();
	if (dropsSubject(source, suggestion)) return false;
	const before = constraints(source);
	const after = constraints(suggestion);
	if (before.obligation && after.obligation) {
		const [, actor, verb] = before.obligation;
		const [, newActor, newVerb] = after.obligation;
		if (
			actor !== newActor ||
			(verb === 'must' && newVerb !== 'must') ||
			(newVerb === 'will' && /^(?:might|could|can|would)$/.test(verb))
		)
			return false;
	}
	return (
		before.negatives === after.negatives &&
		(!before.negatives || !before.temporary || after.temporary) &&
		before.hedges === after.hedges &&
		same(before.conditions, after.conditions) &&
		before.urgent === after.urgent &&
		same(before.deadlines, after.deadlines)
	);
}
