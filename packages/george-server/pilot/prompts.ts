import type { Style, Task } from './types.ts';

const systemPrompt =
	'Create synthetic English pairs for an email and chat writing assistant. Write output FIRST: a correct, natural, polished message. Then derive input from it as specified for the task. The final user-facing text is always output. Preserve all facts, people, numbers, dates, times, amounts, negation, obligations, conditions, tense, sentence count and meaning in both directions. No new greetings, closings, promises, reasons, requests or claims. Avoid sensitive details, contact information, postal addresses, IDs, URLs except exactly https://example.com, quotation marks, markdown, emoji and labels. Each message should be one line of 6 to 28 words. Return only JSON matching the supplied schema.';

const styledSystemPrompt =
	'Create synthetic English pairs for an email and chat writing assistant. Write output FIRST: a correct, natural, polished message. Then derive input from it as specified for the task. The final user-facing text is always output. Preserve all facts, people, numbers, dates, times, amounts, negation, obligations, conditions, tense, sentence count and meaning in both directions. No new greetings, closings, promises, reasons, requests or claims beyond what the task itself requires. Avoid sensitive details, contact information, postal addresses, IDs, URLs except exactly https://example.com, quotation marks, markdown, emoji and labels. Each message should be one line of 6 to 28 words, except clean fragment replies of 3 to 9 words. Return only JSON matching the supplied schema.';

const technicalScenarios = [
	'slow search results on a large catalogue',
	'copying a spreadsheet into a form',
	'a screen reader announcing duplicate labels',
	'saving offline changes after reconnecting',
	'time zones in an analytics chart',
	'a mobile keyboard covering a button',
	'pagination at the end of a list',
	'font rendering in a printed invoice',
	'localisation of currencies',
	'memory usage while resizing images',
	'an empty state on the dashboard',
	'undoing several edits',
	'the desktop update process',
	'test failures that depend on execution order',
	'missing index on an orders table',
	'trimming noisy log messages',
	'rebuilding an outdated cache',
	'rollback of a database change',
	'progress indicators for uploads',
	'permissions for a shared document',
	'a data export with accented names',
	'a video player losing its position',
	'compatibility with an older file format',
	'line breaks in a text editor',
	'connection pooling under load',
	'merging a code review suggestion',
	'retention settings for automatic backups',
	'a broken link in the help viewer',
	'a missing translation in the settings panel',
	'resolving a dependency conflict',
	'response times for large reports',
	'touch navigation on a tablet',
	'converting measurements in a calculator',
	'notification preferences on a phone',
	'validation of optional fields',
	'grouping related errors in a report',
	'filtering archived records',
] as const;
const everydayScenarios = [
	'cooking a family dinner',
	'watering houseplants',
	'planting vegetables in a garden',
	'walking a dog',
	'doing the grocery shop',
	'repairing a bicycle puncture',
	'packing a suitcase for a holiday',
	'loading a dishwasher',
	'folding a basket of laundry',
	'cleaning a kitchen after cooking',
	'feeding a pet',
	'tidying a garage shelf',
	'borrowing a ladder from a neighbour',
	'mending a torn jacket',
	'painting a garden fence',
	'baking a celebration cake',
	'making soup from leftovers',
	'sorting family photographs',
	'choosing shoes at a market',
	'helping a child with homework',
	'writing a birthday card',
	'collecting fallen leaves',
	'cleaning the windows',
	'fixing a dripping tap',
	'organising a bookshelf',
	'buying flowers for a host',
	'preparing a picnic basket',
	'sewing a loose button',
	'washing a car',
	'stacking firewood',
	'feeding garden birds',
	'learning a guitar chord',
	'planting herbs in pots',
	'repairing a garden gate',
	'returning a borrowed book',
	'carrying shopping up the stairs',
	'taking notes during a lecture',
	'explaining a warranty claim',
	'checking the figures in a grant proposal',
	'choosing an accessible theatre seat',
	'navigating a train station',
	'giving feedback on a product design',
	'answering a question from a new colleague',
	'comparing postage options',
	'suggesting a change to a museum exhibit',
	'discussing a book with friends',
	'describing a hiking trail',
	'following up on a missing refund',
	'sharing a travel tip',
	'proofreading a newsletter',
	'reporting a problem with a rental',
	'commenting on a sports result',
	'recommending a podcast',
	'using a public library service',
	'checking an expense claim',
	'planning a community art project',
	'gathering opinions on a new policy',
	'requesting feedback on a draft',
	'explaining how to redeem a voucher',
] as const;

const styledForms = [
	'plain statement',
	'polite request',
	'direct question',
	'brief explanation',
	'offer of help',
	'confirmation',
	'short report of a problem',
] as const;

const dialectKinds = ['British English', 'Australian English', 'Canadian English'] as const;

const styleInstructions: Record<Style, string> = {
	email:
		'Style email: write polished everyday email prose in complete sentences with explicit, polite wording and no texting shorthand, fragments, greetings, sign-offs, subjects or labels, because the message is one line. Use full verb forms where natural and name the object and detail plainly.',
	chat: 'Style chat: sound like a natural everyday chat message, using contractions such as do not written as don’t, I will written as I’ll and we have written as we’ve where they fit naturally in most examples. Use warm plain wording, a capital start and final punctuation. Avoid slang, texting abbreviations and repeated openings.',
	fragment:
		'Style fragment: fragments are allowed ONLY for task clean, as a deliberate elliptical reply of 3 to 9 words whose meaning is complete in context, such as a short confirmation, agreement or answer. For every other task write complete sentences of 6 to 28 words and never use a fragment.',
	technical:
		'Style technical: use the ordinary language of software users and engineers discussing a single realistic issue. Use a specific technical detail relevant to that issue. Include a camelCase identifier or a technical acronym only where it would naturally be used. Do not bolt unrelated activities together or invent credentials, company names, filenames or personal data.',
	dialect:
		'Style dialect: use one valid dialect per example with correct spellings and natural idioms for that dialect, keeping it consistent in both messages. Do not treat a dialect spelling as a grammar or wrong-word error. British collective nouns with plural agreement are allowed ONLY in clean examples; in all other tasks avoid collective nouns whose agreement could be ambiguous.',
	facts:
		'Style facts: every example must centre on at least one protected factual token preserved character-for-character in both messages, rotating fictional person, place and product names, amounts of money, percentages, counts, measurements and exact dates used as data such as a price, score, receipt or label, never as an appointment. Include at least one digit in every example. Do not reformat, spell out, round or alter any name or figure in either direction.',
};

const friendlierStyledNote =
	'For friendlier variety: rephrase the whole main verb phrase and sentence approach in every example, rotating approaches such as could you, would you mind, would it be possible to, it would help if, I would be grateful if and gentler wording for a problem or complaint. Never rely on inserting kindly or please alone, adding Hello or thank you, or any generic boilerplate; those words may appear only alongside a genuine rephrasing. Preserve modality, obligation strength, certainty, deadlines and negation exactly: do not turn a must into a maybe, a statement into a hedge, or a request into a different obligation, and do not add thanks for something that has not happened.';

const expandedConfusedKinds = [
	'their (possessive) → there',
	'there (location) → their',
	'your (possessive) → you’re',
	'you’re (you are) → your',
	'its (belonging) → it’s',
	'it’s (it is) → its',
	'to (toward) → too',
	'too (excessively) → to',
	'too (also) → two',
	'two (number) → too',
	'to (toward) → two',
	'two (number) → to',
	'then (next) → than',
	'than (comparison) → then',
	'effect (noun result) → affect',
	'affect (influence) → effect',
	'advise (verb) → advice',
	'advice (noun) → advise',
	'lose (misplace) → loose',
	'loose (not tight) → lose',
	'accept (agree to receive) → except',
	'except (excluding) → accept',
	'principle (rule) → principal',
	'principal (main person) → principle',
	'stationery (paper goods) → stationary',
	'stationary (not moving) → stationery',
	'quite (very) → quiet',
	'quiet (silent) → quite',
	'past (gone by) → passed',
	'passed (moved by) → past',
	'complement (complete) → compliment',
	'compliment (praise) → complement',
	'desert (dry land) → dessert',
	'dessert (sweet dish) → desert',
	'whether (choice) → weather',
	'weather (conditions) → whether',
	'brake (stopper) → break',
	'break (rest) → brake',
	'piece (part) → peace',
	'peace (calm) → piece',
	'here (location) → hear',
	'hear (listen) → here',
	'write (compose) → right',
	'right (correct) → write',
	'new (fresh) → knew',
	'knew (understood) → new',
	'weak (feeble) → week',
	'week (seven days) → weak',
	'allowed (permitted) → aloud',
	'aloud (audibly) → allowed',
	'flour (ground grain) → flower',
	'flower (bloom) → flour',
	'discreet (tactful) → discrete',
	'discrete (separate) → discreet',
	'board (plank) → bored',
	'bored (uninterested) → board',
	'seem (appear) → seam',
	'seam (join) → seem',
	'site (place) → sight',
	'sight (vision) → cite',
	'cite (quote) → site',
	'role (part) → roll',
	'roll (turn over) → role',
	'whole (complete) → hole',
	'hole (opening) → whole',
	'buy (purchase) → by',
	'by (near) → buy',
	'raise (lift) → rise',
	'rise (go up) → raise',
	'four (number) → for',
	'for (intended for) → four',
	'through (into) → threw',
	'threw (tossed) → through',
	'led (guided in the past) → lead',
	'lead (guide now) → led',
] as const;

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
	style?: Style,
): { role: 'user' | 'system'; content: string }[] {
	if (style !== undefined) {
		const start = batch - 1;
		const scenarios = style === 'technical' ? technicalScenarios : everydayScenarios;
		const perExample = Array.from({ length: count }, (_, index) => {
			const scenario = scenarios[(start * 13 + index * 5) % scenarios.length];
			const form = styledForms[(start + index) % styledForms.length];
			const dialect =
				style === 'dialect'
					? ` Use ${dialectKinds[(start + index) % dialectKinds.length]} spelling and idiom.`
					: '';
			const factKind =
				style === 'facts'
					? ` Centre it on ${protectedKinds[(start + index) % protectedKinds.length]}.`
					: '';
			return `Example ${index + 1}: scenario "${scenario}"; form "${form}".${dialect}${factKind}`;
		});
		const focus =
			task === 'grammar' || task === 'protected'
				? `For this batch favour these grammar error types, rotating them across examples: ${rotate(grammarErrors, start, 3).join(', ')}.`
				: task === 'wrongWord'
					? `CORRECT output word → WRONG input word, in example order: ${rotate(expandedConfusedKinds, 7 * start, count).join('; ')}.`
					: '';
		const wordCount = task === 'clean' && style === 'fragment' ? '3 to 9 words' : '6 to 28 words';
		const userPrompt = [
			`Create exactly ${count} synthetic examples for task "${task}" in style "${style}" in batch ${batch}. Use the scenarios and forms below as starting points. If one clashes with the task, invent a more plausible situation in the same style. Use a single coherent topic per message.`,
			taskInstructions[task],
			styleInstructions[style],
			task === 'friendlier' ? friendlierStyledNote : '',
			'Styled rules: use varied everyday non-scheduling scenarios; avoid meetings, appointments, weekday names, calendars, scheduling and dated arrangements as scenarios, and avoid repeated templated requests or openings. Invent fresh verbs, objects, actors and sentence structures for every example; do not merely swap names, numbers or topics in a repeated template. Where style and task seem to conflict, the task governs the input and output roles and the style governs scenario and voice within those roles.',
			perExample.join('\n'),
			focus,
			`Both messages are one line of ${wordCount}, start with a capital letter, use normal sentence case and end in punctuation. Keep error tasks to exactly one unambiguous change. For tone tasks use grammatical messages on BOTH sides, preserve facts, actors, modality, obligations and protected tokens exactly, and add no greeting, closing, promise, reason or new claim unless the task instruction itself requires the voice change. Return only {"examples":[{"output":"...","input":"..."}]} with the requested number of pairs.`,
		]
			.filter((part) => part !== '')
			.join('\n');
		return [
			{ role: 'system', content: styledSystemPrompt },
			{ role: 'user', content: userPrompt },
		];
	}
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
