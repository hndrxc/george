const word = /[\p{L}\p{M}]+(?:[-'’][\p{L}\p{M}]+)*/gu;
const opener =
	/^(?:a|an|and|are|as|at|be|before|by|but|can|could|dear|did|do|does|for|from|good|had|has|have|hello|here|hey|hi|how|if|in|is|it|just|kindly|let|may|might|must|my|no|now|on|our|please|shall|should|so|sorry|thank|thanks|that|the|there|these|this|to|was|we|well|were|what|when|where|who|why|will|would|yes|you|your|also|finally|however|unfortunately|then|after)$/i;
const imperative =
	/^(?:add|approve|ask|attach|bring|call|check|complete|confirm|contact|copy|email|ensure|find|follow|forward|get|give|help|include|inform|keep|let|make|meet|note|notify|pay|ping|provide|reach|remind|reply|review|schedule|see|send|share|sign|submit|tell|update|verify|write)$/i;
const object =
	/^\s+(?!(?:will|can|was|is|has|would|had|might|must|should)\b)[\p{L}\p{N}\p{Sc}@“"']/u;
const topic = /^(?:deadlines?|offices?|subjects?|submissions?)$/i;
const fragment =
	/^(?:running|waiting|working|calling|sending|following|checking|looking|writing|hoping)$/i;

function startsSentence(name: string, rest: string) {
	if (/^(?:Will|May)$/.test(name)) return /^\s+(?:I|you|we|he|she|they|it|there)\b/.test(rest);
	if (opener.test(name)) return true;
	if (!/^\p{Lu}\p{Ll}+$/u.test(name)) return false;
	if (imperative.test(name) || fragment.test(name)) return object.test(rest);
	return topic.test(name) && /^(?::|\s+\p{Ll})/u.test(rest);
}

export function rewriteNames(text: string): string[] {
	const result = [];
	for (const { 0: token, index } of text.matchAll(word)) {
		const normalized = token.replaceAll('’', "'");
		const name = normalized.replace(/'s$/i, '');
		if (
			/^(?:i|you|he|she|we|they|it|that|there|let|who)(?:'\w+)?$|^(?:mr|ms|mrs|dr|prof)$/i.test(
				name,
			)
		)
			continue;
		const prefix = text.slice(0, index);
		const addressee =
			/\b(?:thanks|thank you|hello|hi|hey|dear),?\s+$/i.test(prefix) &&
			!opener.test(name) &&
			!/^(?:again|everyone|everybody|folks|all|team)$/i.test(name);
		if (!addressee) {
			if (!/\p{Lu}/u.test(name)) continue;
			if (
				normalized === name &&
				/(?:^|[.!?\n])\s*$/u.test(prefix) &&
				startsSentence(name, text.slice(index + token.length))
			)
				continue;
		}
		result.push(name.toLowerCase());
	}
	return result;
}
