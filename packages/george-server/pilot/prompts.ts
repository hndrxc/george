import type { Task } from './types.ts';

const systemPrompt =
	'Create synthetic English pairs for an email and chat writing assistant. Write output FIRST: a correct, natural, polished message. Then derive input from it as specified for the task. The final user-facing text is always output. Preserve all facts, people, numbers, dates, times, amounts, negation, obligations, conditions, tense, sentence count and meaning in both directions. No new greetings, closings, promises, reasons, requests or claims. Avoid sensitive details, contact information, postal addresses, IDs, URLs except exactly https://example.com, quotation marks, markdown, emoji and labels. Each message should be one line of 6 to 28 words. Return only JSON matching the supplied schema.';

const taskInstructions: Record<Task, string> = {
	clean:
		'Task clean: write fully correct natural English with correct grammar, word choice, spelling, capitalization, and punctuation, and set output exactly equal to input, character for character. Do not improve, shorten, formalize, or alter anything. Vary statements, questions, requests, confirmations, and explanations, and avoid awkward or borderline sentences.',
	grammar:
		'Task grammar: put exactly one definite, unambiguous grammar error in the input and correct only that error in the output with the smallest possible change. The rest of the input must be flawless. Use local errors such as subject-verb agreement, verb form or tense, article choice or omission, preposition choice, pronoun case, plural form, comparative form, possessive form, or a missing auxiliary word. Do not add a second error, fix spelling or word choice, or make a stylistic rewrite.',
	wrongWord:
		'First write a fully CORRECT output where one of the specified words is essential and the meaning is obvious. Make input by replacing ONLY that word with a specified WRONG real word. The first word in each direction below goes into output; the second goes into input. Check that input makes no sense but output reads naturally. Do not fix the deliberate mistake in input. Use each direction before repeating any.',
	protected:
		'Task protected: put exactly one definite grammar error in the input and correct only that error in the output. Every input must contain at least one digit and protected wording whose exact form must be retained in the output, such as an exact date or time, an amount or percentage, a fictional proper name, or a fictional example.com link. Preserve protected tokens character for character: do not reformat dates, expand or shorten forms, spell out numbers, alter name spelling or capitalization, or change a link. The rest of the input must be flawless.',
	formal:
		'Task formal: write a direct, professional request or status update as output. For input use ordinary conversational synonyms and contractions with normal capitalization, punctuation and complete grammar. Prefer simple idioms with clear equivalents such as look over versus review or let me know versus inform me. Replace at least one casual phrase in every pair: expanding a contraction or swapping a single plain word is not enough. Use contractions only after pronouns or with not, never after nouns. No texting shorthand, acronyms, slang, greetings or ornate business jargon. Retain the exact subject, object, timing, tense, obligation and certainty.',
	friendlier:
		'Task friendlier: write a blunt or curt but not rude input of 10 to 24 words that asks for something, reports a problem or gives feedback, and an output that rephrases the whole sentence so it sounds noticeably warmer. Inserting please, kindly or a remark such as I am happy to share is not enough: change the main verb phrase as well. Use a different approach for each example, such as could you, would you mind, we would appreciate it if, it would help if, or gentler wording for a problem. Use at least one courteous word. Preserve all facts, actors, negation, deadlines, obligations, modality, sentence count, and protected tokens exactly. Do not add a greeting, closing, thanks for something that has not happened, promise, reason, or new claim.',
	shorter:
		'Task shorter: write a wordy input that a busy person might really send, using roundabout phrases, repeated ideas or a slow opening such as I just wanted to let you know that, and an output with at least a quarter fewer words that still has 6 to 28 words. Do not create wordiness by sprinkling in actually, really, kindly, currently or definitely. Remove only redundancy and filler: preserve all facts, actors, negation, modality, sentence count, and protected tokens exactly, and do not drop content or add anything.',
	clearer:
		'Task clearer: write a somewhat tangled or wordy input whose intended facts are recoverable and a noticeably clearer output in simple, direct wording and straightforward structure. Preserve all facts, actors, negation, modality, sentence count, and protected tokens exactly, and do not add explanations, reasons, greetings, closings, or new claims.',
};

const domains = [
	'workplace scheduling',
	'project status updates',
	'customer support replies',
	'meeting arrangements',
	'school and coursework',
	'volunteer coordination',
	'household planning',
	'travel planning',
	'product feedback',
	'team messages',
	'event planning',
	'community notices',
	'interview arrangements',
	'office administration',
	'personal errands by chat',
	'study group messages',
	'club and sports schedules',
	'delivery and pickup arrangements',
	'budget and expense notes',
	'document sharing and reviews',
	'training and onboarding',
	'maintenance requests',
	'conference arrangements',
	'neighborhood updates',
] as const;

const sentenceForms = [
	'plain statements',
	'polite requests',
	'direct questions',
	'status updates',
	'confirmations',
	'reminders',
	'brief explanations',
	'offers of help',
] as const;

const grammarErrors = [
	'subject-verb agreement',
	'verb form after an auxiliary',
	'past participle after have or has',
	'a missing article before an ordinary singular count noun',
	'the base verb after must or can',
	'pronoun case',
	'a plural noun ending',
	'a comparative form',
	'singular agreement with each of the followed by a plural noun',
	'a missing auxiliary word',
] as const;

const confusedKinds = [
	'advice (noun) → advise',
	'their (possessive) → there',
	'than (comparison) → then',
	'lose (misplace) → loose',
	'quite (very) → quiet',
	'here (location) → hear',
	'week (seven days) → weak',
	'too (excessively) → to',
	'affect (influence) → effect',
	'accept (agree to) → except',
	'break (rest) → brake',
	'whether (choice) → weather',
	'piece (part) → peace',
	'stationery (writing materials) → stationary',
	'your (possessive) → you’re',
	'allowed (permitted) → aloud',
	'write (compose) → right',
	'principle (rule) → principal',
	'past (position or time) → passed',
	'buy (purchase) → by',
	'advise (verb) → advice',
	'effect (noun) → affect',
	'loose (not tight) → lose',
	'then (next) → than',
] as const;

const protectedKinds = [
	'exact dates and times',
	'amounts and percentages',
	'fictional person names',
	'fictional place and product names',
	'links written exactly as https://example.com with no path or query',
	'counts and durations written with digits',
] as const;

function rotate<T>(items: readonly T[], start: number, size: number): T[] {
	return Array.from({ length: size }, (_, index) => {
		return items[(start + index) % items.length];
	});
}

export function messages(
	task: Task,
	count: number,
	batch: number,
): { role: 'user' | 'system'; content: string }[] {
	const areas = rotate(domains, batch - 1, 3);
	const forms = rotate(sentenceForms, batch - 1, 3);
	const focus =
		task === 'grammar' || task === 'protected'
			? `For this batch favour these grammar error types, rotating them across examples: ${rotate(grammarErrors, batch - 1, 3).join(', ')}.`
			: task === 'wrongWord'
				? `CORRECT output word → WRONG input word, in example order: ${rotate(confusedKinds, 7 * (batch - 1), count).join('; ')}.`
				: `For this batch favour these sentence forms, rotating them across examples: ${forms.join(', ')}.`;
	const protectedFocus =
		task === 'protected'
			? `Also favour these protected kinds in this batch while keeping a digit in every example: ${rotate(protectedKinds, batch - 1, 3).join(', ')}.`
			: '';
	const userPrompt = [
		`Create exactly ${count} synthetic examples for task "${task}" in batch ${batch}.`,
		taskInstructions[task],
		`Spread the examples across these areas: ${areas.join(', ')}. Use fresh topics, verbs, openings, actors, and sentence structures for every example; do not merely swap names, numbers, or topics in a repeated template. ${focus}${protectedFocus ? ` ${protectedFocus}` : ''}`,
		'Both messages start with a capital letter, use normal sentence case and end in punctuation. If correcting grammar, avoid collective nouns and optional stylistic edits. For tone tasks use grammatical messages on BOTH sides. Retain all actors, time references, details and modal verbs. Keep a request a request, a statement a statement. Return only {"examples":[{"output":"...","input":"..."}]} with the requested number of pairs.',
	].join('\n');
	return [
		{ role: 'system', content: systemPrompt },
		{ role: 'user', content: userPrompt },
	];
}
