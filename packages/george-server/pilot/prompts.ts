import type { Style, Task } from './types.ts';

const systemPrompt =
	'Create synthetic English pairs for an email and chat writing assistant. Write output FIRST: a correct, natural, polished message. Then derive input from it as specified for the task. The final user-facing text is always output. Preserve all facts, people, numbers, dates, times, amounts, negation, obligations, conditions, tense, sentence count and meaning in both directions. No new greetings, closings, promises, reasons, requests or claims. Avoid sensitive details, contact information, postal addresses, IDs, URLs except exactly https://example.com, quotation marks, markdown, emoji and labels. Each message should be one line of 6 to 28 words. Return only JSON matching the supplied schema.';

const styledSystemPrompt =
	'Create synthetic English pairs for an email and chat writing assistant. Write output FIRST: a correct, natural, polished message. Then derive input from it as specified for the task. The final user-facing text is always output. Preserve all facts, people, numbers, dates, times, amounts, perspective (who acts, speaks or is asked), negation, modal force, obligations, conditions, qualifications such as only, still or not yet, tense, sentence count and meaning in both directions, keeping a request a request and a question a question. No new greetings, closings, promises, reasons, requests or claims beyond what the task itself requires. Avoid sensitive details, contact information, postal addresses, IDs, URLs except exactly https://example.com, quotation marks, markdown, emoji and labels. Each message should be one line of 6 to 28 words, except clean fragment replies of 3 to 9 words. Return only JSON matching the supplied schema.';

type TopicCategory = {
	name: string;
	actors: readonly string[];
	topics: readonly string[];
};
const technicalCategories: readonly TopicCategory[] = [
	{
		name: 'software screens and navigation',
		actors: ['a software user', 'a support engineer', 'a product tester', 'an app developer'],
		topics: [
			'slow search results in a large product list',
			'a mobile keyboard covering a button on screen',
			'pagination at the end of a long list',
			'touch navigation on a tablet',
			'an empty state on a dashboard',
			'progress indicators for a large upload',
			'a video player losing its playback position',
			'a screen covered by a notification panel',
			'saved filters disappearing from a list view',
			'keyboard shortcuts that stop working in a settings screen',
			'a brightness slider that resets after restarting',
			'search suggestions covering the results list',
		],
	},
	{
		name: 'software data and reports',
		actors: ['a support engineer', 'a systems administrator', 'a data analyst'],
		topics: [
			'a missing index on an orders table',
			'slow response times for large reports',
			'grouping related errors in a report',
			'filtering archived records in an admin panel',
			'time zones in an analytics chart',
			'a data export with accented names',
			'converting measurements in a calculator',
			'validation of optional fields in a form',
			'connection pooling under heavy load',
			'retention settings for automatic backups',
			'a chart legend covering the plotted values',
			'duplicate rows in a spreadsheet export',
			'totals that disagree between two summary panels',
		],
	},
	{
		name: 'software files and documents',
		actors: ['a product tester', 'a support engineer', 'a document author'],
		topics: [
			'compatibility with an older file format',
			'line breaks in a text editor',
			'font rendering in a printed invoice',
			'copying spreadsheet rows into a form',
			'currency formatting on checkout screens',
			'a missing translation in a settings panel',
			'file names truncated in a dialog',
			'duplicate labels in a printed report',
			'merging a suggested edit into a document',
			'images that shift when a page is printed',
			'a form that clears entries when it is reopened',
			'spellcheck marks removed after closing a document',
		],
	},
	{
		name: 'software performance and reliability',
		actors: ['a systems administrator', 'a support engineer', 'a release engineer'],
		topics: [
			'memory usage while resizing images',
			'rebuilding an outdated cache',
			'rollback of a database change',
			'test failures that depend on execution order',
			'trimming noisy log messages',
			'saving offline edits on reconnecting',
			'undoing a sequence of edits',
			'resolving a dependency conflict',
			'a desktop update that stalls partway through',
			'a shared document with the wrong permissions',
			'an update that removes saved settings',
			'a backup file that cannot be restored',
			'error text cut off at the edge of a dialog',
		],
	},
	{
		name: 'devices, media and access',
		actors: ['a software user', 'a support engineer', 'a help-desk technician'],
		topics: [
			'a screen reader announcing duplicate labels',
			'printer spacing on printed labels',
			'captions missing from a training video',
			'audio levels in a recorded talk',
			'a tablet battery draining during use',
			'a phone microphone sounding faint in calls',
			'a webcam image looking too dark',
			'notification preferences on a phone',
			'a broken link in the help viewer',
			'a microphone echoing during one-to-one calls',
			'screen brightness flickering on battery power',
			'a tracking pad that ignores light touches',
		],
	},
];
const everydayCategories: readonly TopicCategory[] = [
	{
		name: 'workplace',
		actors: ['a colleague', 'a shift supervisor', 'an office assistant', 'a workshop technician'],
		topics: [
			'checking figures in a draft report',
			'proofreading a team announcement',
			'labelling storage boxes in a stockroom',
			'sorting returned forms into piles',
			'checking a poster draft for clear wording',
			'preparing handouts for a training session',
			'inspecting packed boxes against a delivery note',
			'writing a product description from notes',
			'reviewing comments left by customers',
			'organising samples on a workshop shelf',
			'rewriting a safety sign for a storeroom shelf',
			'summarising feedback from a product trial',
			'counting items in a stationery cupboard',
			'checking a printed leaflet for errors',
			'sorting delivery notes into piles',
			'drafting a short welcome note for new starters',
		],
	},
	{
		name: 'academic',
		actors: ['a student', 'a tutor', 'a classmate', 'a librarian'],
		topics: [
			'annotating a chapter in a textbook',
			'revising vocabulary cards for a quiz',
			'checking entries in a laboratory notebook',
			'choosing a book for an essay',
			'checking citations in a draft essay',
			'comparing notes from different readings',
			'labelling diagrams in a science report',
			'drafting a question for a class discussion',
			'reviewing feedback on a written assignment',
			'organising photographs for a geography project',
			'rehearsing a talk from a written outline',
			'checking calculations in a mathematics exercise',
			'shelving returned books in a library',
			'comparing maps for a history project',
			'comparing two sources that disagree in an essay',
			'summarising one textbook chapter in a single sentence',
		],
	},
	{
		name: 'retail',
		actors: ['a shop assistant', 'a store manager', 'a customer', 'a checkout assistant'],
		topics: [
			'checking a price label on a shelf',
			'arranging a window display',
			'helping a customer compare shoe sizes',
			'packing a purchase at the counter',
			'writing a shelf sign for a special offer',
			'checking the total on a receipt',
			'finding a gift for a customer',
			'inspecting packaging for damage',
			'showing a customer where a product is displayed',
			'comparing materials in a pair of gloves',
			'checking stock labels on a display shelf',
			'folding clothes on a display table',
			'guiding a visitor to a department in a store',
			'matching a lost glove to its owner at the counter',
			'wrapping a fragile purchase in tissue paper',
		],
	},
	{
		name: 'community',
		actors: ['a volunteer', 'a club secretary', 'a club member', 'a hall caretaker'],
		topics: [
			'sorting donations for a food bank',
			'preparing welcome packs for new club members',
			'writing clear directions to a community workshop',
			'planting flowers by a library entrance',
			'organising a lost property box',
			'arranging books at a charity shop',
			'painting a community noticeboard',
			'welcoming visitors to a local exhibition',
			'checking handouts for a community workshop',
			'collecting litter in a local park',
			'preparing name badges for a club event',
			'repairing a noticeboard door',
			'sorting toys for a play session',
			'proofreading reply slips for a club outing',
			'setting out chairs for a quiz evening',
			'sorting donated clothes by size',
		],
	},
	{
		name: 'travel',
		actors: ['a travel companion', 'a passenger', 'a tour guide', 'a hotel guest'],
		topics: [
			'reading a museum map',
			'choosing a seat on a train',
			'finding a platform sign in a station',
			'packing documents in a travel bag',
			'checking luggage tags for a journey',
			'comparing guidebook advice for a city visit',
			'buying a ticket from a ticket machine',
			'describing a hotel room to a friend',
			'asking for directions to a waterfront',
			'choosing souvenirs in a market',
			'reading signs in an aquarium',
			'comparing routes on a bus map',
			'checking details on a ferry ticket',
			'finding a viewpoint on a walking trail',
			'asking a driver about the next stop on a bus route',
			'comparing two hotel room descriptions before choosing',
		],
	},
	{
		name: 'sports',
		actors: ['a coach', 'a team captain', 'a referee', 'a player'],
		topics: [
			'checking equipment in a sports bag',
			'discussing a match result with teammates',
			'choosing a training drill for a team',
			'marking boundaries on a playing field',
			'writing a short match report',
			'cleaning sports kit in a changing room',
			'selecting a ball for practice',
			'counting scores in a team game',
			'stretching muscles during a cool-down routine',
			'comparing running routes in a park',
			'checking a swimming cap and goggles',
			'describing a memorable goal in a match',
			'organising training vests for a session',
			'watching a training match from the sideline',
			'checking a stopwatch against a phone timer',
			'packing spare balls for a training session',
		],
	},
	{
		name: 'leisure',
		actors: ['a friend', 'a day visitor', 'a hobbyist', 'an art student'],
		topics: [
			'choosing a novel for a reading group',
			'recommending a film to a friend',
			'arranging photographs in an album',
			'testing camera settings in a park',
			'sketching a landscape outdoors',
			'sorting records in a music collection',
			'discussing the ending of a novel',
			'comparing views from concert seats',
			'visiting an exhibition in a gallery',
			'learning rules for a board game',
			'choosing paint shades for a sketch',
			'writing a postcard during a trip',
			'identifying birds in a nature guide',
			'learning a guitar chord',
			'choosing a puzzle for a rainy afternoon',
			'learning basic steps for a folk dance',
		],
	},
	{
		name: 'everyday troubleshooting',
		actors: ['a tenant', 'a customer', 'a homeowner', 'a housemate'],
		topics: [
			'a bicycle wheel losing air',
			'a leaking water bottle in a backpack',
			'a jammed zip on a jacket',
			'a wobbly table leg',
			'a torn map with a missing corner',
			'a loose button on a coat',
			'a squeaky door hinge',
			'a dripping water pipe under a sink',
			'a cracked strap on a bag',
			'ink fading on a printed label',
			'a sticking drawer in a desk',
			'a frayed shoelace on a running shoe',
			'a sealed jar that will not open',
			'a kettle that switches off early',
			'a freezer drawer that sticks when full',
			'a shower head spraying sideways',
			'a charging cable splitting near the plug',
		],
	},
	{
		name: 'food and cooking',
		actors: ['a home cook', 'a keen baker', 'a shopper', 'a housemate'],
		topics: [
			'comparing two recipes for a vegetable soup',
			'labelling jars of dried herbs',
			'checking labels on jars in a store cupboard',
			'packing a picnic basket for a park lunch',
			'choosing ingredients for a fruit salad',
			'storing leftover soup in sealed containers',
			'cleaning a chopping board after preparing vegetables',
			'folding napkins for a family lunch',
			'comparing oven temperatures in two recipes',
			'washing rice before cooking it for a curry',
			'packing lunchboxes for a school trip',
			'tasting a sauce and adding seasoning',
			'sorting cutlery into a kitchen drawer',
		],
	},
	{
		name: 'gardening',
		actors: ['a gardener', 'an allotment holder', 'a nursery assistant', 'a keen plant grower'],
		topics: [
			'watering tomato plants in a greenhouse',
			'weeding a flower bed beside a path',
			'checking soil moisture in plant pots',
			'pruning a rose bush with new growth',
			'planting herb seedlings in a raised bed',
			'tying bean canes together with string',
			'raking fallen leaves from a lawn',
			'picking ripe strawberries from a planter',
			'labelling seed trays with plant names',
			'comparing flower colours in a seed catalogue',
			'mending a torn compost bag',
			'choosing pots for seedlings on a windowsill',
		],
	},
];
const simpleForms = [
	'plain statement naming the subject, verb and object',
	'polite request naming the exact action and object',
	'direct question asking for a specific detail',
	'brief explanation in a simple main clause',
	'confirmation repeating one exact detail',
	'object-first statement naming the item before the action',
	'statement with a fronted detail phrase',
	'question beginning with a wh-word',
	'statement with a trailing detail phrase',
	'negative plain statement in simple wording',
	'first-person plain statement naming the action and object',
	'item-first statement with the item as subject',
	'question asking whether a named detail still holds',
	'conditional statement whose clause fits both messages',
] as const;
const styledForms = [
	'plain statement naming subject, verb and object in any natural order',
	'object-first statement naming the item before the action',
	'statement beginning with a detail from the setting',
	'problem report beginning with the affected item',
	'polite request naming the exact action and object',
	'request softened with please placed naturally inside the sentence',
	'request for information about a named item',
	'direct question asking for a specific detail',
	'question beginning with a wh-word',
	'yes-or-no question beginning with an auxiliary verb',
	'offer of help naming a specific item or task',
	'confirmation repeating one exact detail',
	'brief explanation in a simple main clause',
	'statement with a fronted detail phrase',
	'statement with a trailing detail phrase after the main clause',
	'statement reporting a completed action with its object',
	'description of a place or item in plain language',
	'comparison of options named in the topic',
	'suggestion naming a concrete alternative',
	'feedback statement naming a strength and a needed change',
	'instruction naming a sequence of actions in one sentence',
	'negative statement where negation carries essential meaning',
	'conditional statement whose clause applies to both messages',
	'answer giving a specific detail implied by the topic',
	'first-person statement naming the action and its object',
	'statement with the named item as subject and a present-tense verb',
	'question asking whether a named detail still holds',
	'statement reporting what remains to be done with the named item',
	'statement with a qualification such as still, only or already, only where the topic implies it',
	'statement contrasting a completed part with a remaining part where the topic implies both',
	'question formed with a modal auxiliary and the named object',
	'negative question checking a named detail',
] as const;
const friendlierForms = [
	'open with the affected item, then soften the request using could you',
	'begin with the reason in both messages; use would you in the second clause',
	'open with the setting, then use please and rephrase the whole request',
	'turn a direct request for help into a specific request using I would appreciate your help',
	'put a short detail first, then use could you please and a more considerate verb',
	'state the problem first, then soften a blunt request with would you',
	'a request in question form; rephrase the action and end with please',
	'a first-person account of a problem followed by a request using could you',
	'mention the recipient’s item first, then request a specific action using please',
	'start with a shared goal and soften the request using would you please',
	'begin with a concrete location phrase, then use would you and a considerate phrase',
	'start with a time or condition already in the input; soften the request with could you',
	'ask someone to help with an action using please and a gentle verb phrase',
	'put a constraint first and request help using I would appreciate',
	'a short question seeking a detail; use could you tell me in the output',
	'a polite question requesting a decision using would you and an action verb',
] as const;
const formalForms = [
	'look into a specific problem → investigate it',
	'go over a document or detail → review it',
	'let someone know → inform the same person',
	'bring up an issue → raise that issue',
	'try to find out → attempt to determine',
	'get in touch with → contact',
	'sort out a problem → resolve it',
	'put off an action → postpone the same action',
	'go ahead with → proceed with',
	'give someone a hand with → assist the same person with',
	'send back an item → return it',
	'make sure that → ensure that',
	'get hold of a needed item → obtain it',
	'point out a detail → highlight it',
	'deal with an issue → address it',
	'ask for something → request it',
	'get something ready → prepare it',
	'find out what caused a problem → determine its cause',
	'work out the amount → calculate it',
	'get rid of an unwanted item → remove it',
] as const;
const clearerForms = [
	'one ordinary passive sentence with an explicit by-agent → active voice with the same actor',
	'replace a wordy verb phrase with a precise action verb',
	'turn a single abstract noun phrase into a verb with the same explicit subject',
	'move a long interrupting clause out from between subject and verb',
	'replace an unambiguous pronoun with its noun already in the sentence',
	'put an existing cause before its effect without changing either',
	'simplify a long relative clause while retaining all its details',
	'take an action buried in the middle of a sentence and make it the main verb',
	'replace a roundabout way of describing a fault with a direct description',
	'make the existing steps easier to follow by putting them in chronological order',
	'clarify a condition by placing it beside the action it already governs',
	'replace an indirect question with a direct question about exactly the same detail',
] as const;
const fragmentForms = [
	'short confirmation fragment naming the item',
	'short agreement fragment with a polite qualifier',
	'short answer fragment giving one specific detail',
	'brief elliptical reply that is complete only in context',
	'short confirmation naming the item and its state',
	'brief answer giving one specific detail from the topic',
	'short agreement carrying a still or not yet qualification where it fits',
	'short elliptical reply naming the result of the action',
] as const;

const dialectKinds = ['British English', 'Australian English', 'Canadian English'] as const;

const styleInstructions: Record<Style, string> = {
	email:
		'Style email: write polished everyday email prose in complete sentences with explicit, polite wording and no texting shorthand, fragments, greetings, sign-offs, subjects or labels, because the message is one line. Use full verb forms where natural and name the object and detail plainly.',
	chat: 'Style chat: sound like a natural everyday chat message, using contractions such as do not written as don’t, I will written as I’ll and we have written as we’ve where they fit naturally, except that formal output never uses contractions and email style uses full forms. Use warm plain wording, a capital start and final punctuation. Avoid slang, texting abbreviations and repeated openings.',
	fragment:
		'Style fragment: fragments are allowed ONLY for task clean, as a deliberate elliptical reply of 3 to 9 words whose meaning is complete in context, such as a short confirmation, agreement or answer. For every other task write complete sentences of 6 to 28 words and never use a fragment.',
	technical:
		'Style technical: stay inside one software, device, data or support issue from the assigned technical category. Use a specific technical detail relevant to that issue. Include a camelCase identifier or a technical acronym only where it would naturally be used. Do not bolt unrelated activities together, do not import household, travel or retail errands, and invent no credentials, company names, filenames or personal data.',
	dialect:
		'Style dialect: use one valid dialect per example with correct spellings and natural idioms for that dialect, keeping it consistent in both messages and using no spelling or idiom from another dialect. Do not treat a dialect spelling as a grammar or wrong-word error. British collective nouns with plural agreement are allowed ONLY in clean examples; in all other tasks avoid collective nouns whose agreement could be ambiguous. In error tasks keep wording plain so the single intended error stands out.',
	facts:
		'Style facts: every example must centre on at least one protected factual token preserved character-for-character in both messages, rotating fictional person, place and product names, amounts of money, percentages, counts, measurements and exact dates used as data such as a price, score, receipt or label, never as an appointment. Include at least one digit in every example. Do not reformat, spell out, round or alter any name or figure in either direction.',
};

const styledToneInstructions: Partial<Record<Task, string>> = {
	formal:
		'Task formal: BOTH messages must be free of contractions. For each example use the professional phrase on the RIGHT of the arrow in output, then use its conversational multiword equivalent on the LEFT in input, inflected naturally. Never paste a placeholder like it or someone instead of the actual object. Keep the rest of the message unchanged. Choose a different everyday multiword expression if the one suggested is unsuitable. Use varied subjects and tenses. No extra formality wrappers or I confirm. Expanding contractions, adding please or changing only one word is NOT a valid example.',
	shorter:
		'Task shorter: write the output first as a short natural message, then make the input by saying the same thing wordily, using a natural roundabout expression or longer prepositional phrase. Never repeat words or clauses as padding, use the act of or carry out the, or invent a stilted preamble. The output removes several redundant words and nothing else. Keep every fact, actor, object, detail, condition, deadline, name and number exactly the same in both messages, with the same perspective, certainty, modal force, negations and qualifications such as only, still or not yet, keep both sides grammatical, and add nothing to either side.',
	clearer:
		'Task clearer: write a direct output, then derive a grammatical, idiomatic but less clear input using the suggested technique. BOTH must follow ordinary English word order. Never front the object, scramble words, use a hanging topic, pad with the act of or carry out the, or start with The followed by a gerund. Do not turn a statement into a request, infer who acted, or invent a cause. Prefer natural, slightly bureaucratic prose with one clear issue that the rewrite resolves.',
	friendlier:
		'Task friendlier: write a warm, considerate request. Use could you, would you, appreciate or please AFTER a concrete opening detail, not as the first words. Derive the input as the same request in direct, blunt wording. Make TWO changes: the courtesy frame AND a warmer verb phrase, such as tell me → let me know, send → pass along, explain → walk me through, fix → put right, show → give a demonstration of, reply → get back to me, return → bring back. Pick a natural equivalent for the exact action. If removing the courtesy words leaves the same wording as the input, redo that pair. Write a single sentence with a natural introductory detail ending in a comma and so. Keep that entire introduction, punctuation and connective identical on both sides. Never change doing the job to helping with it. Do not hedge a fact, weaken an obligation, add a reason, condition or task, or thank anyone for an unfinished action.',
};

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

const styledGrammarErrors = [
	'subject-verb agreement',
	'verb form after an auxiliary',
	'past participle after have or has',
	'a missing article before an ordinary singular count noun',
	'the base verb after must or can',
	'pronoun case',
	'a plural noun ending',
	'a comparative form',
	'an irregular plural noun form that fits the topic',
	'determiner choice before a singular count noun',
	'preposition choice after a common verb',
	'a possessive form',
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
function gcd(a: number, b: number): number {
	return b === 0 ? a : gcd(b, a % b);
}
function seedHash(values: readonly number[]): number {
	let hash = 2166136261;
	for (const value of values) hash = Math.imul(hash ^ (value | 0), 16777619);
	return hash >>> 0;
}
function textSeed(text: string): number {
	let hash = 2166136261;
	for (let index = 0; index < text.length; index++)
		hash = Math.imul(hash ^ text.charCodeAt(index), 16777619);
	return hash >>> 0;
}
function coprimeStep(length: number, seed: number, salt: number): number {
	if (length <= 1) return 0;
	let step = 1 + (seedHash([seed, salt, 211]) % (length - 1));
	while (gcd(step, length) !== 1) step = step === length - 1 ? 1 : step + 1;
	return step;
}
function slotIndex(length: number, seed: number, salt: number, position: number): number {
	if (length <= 1) return 0;
	const offset = seedHash([seed, salt, 101]) % length;
	return (offset + position * coprimeStep(length, seed, salt)) % length;
}

export function messages(
	task: Task,
	count: number,
	batch: number,
	style?: Style,
): { role: 'user' | 'system'; content: string }[] {
	if (style !== undefined) {
		const seed = seedHash([textSeed(task), textSeed(style)]);
		const categories = style === 'technical' ? technicalCategories : everydayCategories;
		const formsPool =
			task === 'friendlier'
				? friendlierForms
				: task === 'formal'
					? formalForms
					: task === 'clearer'
						? clearerForms
						: style === 'fragment' && task === 'clean'
							? fragmentForms
							: task === 'grammar' || task === 'protected' || task === 'wrongWord'
								? simpleForms
								: styledForms;
		const origin = batch > 0 ? batch - 1 : 0;
		const categoryOffset = seedHash([seed, 17]) % categories.length;
		const formOffset = seedHash([seed, 401, 101]) % formsPool.length;
		const formStep = coprimeStep(formsPool.length, seed, 401);
		let formKick = 0;
		for (let kick = 1; kick <= formsPool.length; kick++) {
			if (
				gcd(categories.length * formStep + kick, formsPool.length) === 1 &&
				(formStep + kick) % formsPool.length !== 0
			) {
				formKick = kick;
				break;
			}
		}
		const formDelta = categories.length * formStep + formKick;
		const cycleKicks = categories.map((category, categoryIndex) => {
			const actorStep = coprimeStep(category.actors.length, seed, 300 + categoryIndex);
			let actorKick = 0;
			for (let kick = 1; kick <= category.actors.length; kick++) {
				if (
					gcd(category.topics.length * actorStep + kick, category.actors.length) === 1 &&
					(actorStep + kick) % category.actors.length !== 0
				) {
					actorKick = kick;
					break;
				}
			}
			let formCycleKick = 0;
			for (let kick = 1; kick <= formsPool.length; kick++) {
				if (
					gcd(category.topics.length * formDelta + kick, formsPool.length) === 1 &&
					(formDelta + kick) % formsPool.length !== 0
				) {
					formCycleKick = kick;
					break;
				}
			}
			return { actorKick, formCycleKick };
		});
		const confusedStart =
			(seedHash([textSeed(task), textSeed(style), 701]) % expandedConfusedKinds.length) + origin;
		const perExample = Array.from({ length: count }, (_, index) => {
			const global = origin + index;
			const shifted = global + categoryOffset;
			const categoryIndex = shifted % categories.length;
			const occurrence = Math.floor(shifted / categories.length);
			const category = categories[categoryIndex];
			const topicCycle = Math.floor(occurrence / category.topics.length);
			const topic =
				category.topics[slotIndex(category.topics.length, seed, 200 + categoryIndex, occurrence)];
			const actorBase = slotIndex(category.actors.length, seed, 300 + categoryIndex, occurrence);
			const actor =
				category.actors[
					(actorBase + topicCycle * cycleKicks[categoryIndex].actorKick) % category.actors.length
				];
			const form =
				formsPool.length <= 1
					? formsPool[0]
					: formsPool[
							(formOffset +
								global * formStep +
								occurrence * formKick +
								topicCycle * cycleKicks[categoryIndex].formCycleKick) %
								formsPool.length
						];
			const dialect =
				style === 'dialect'
					? ` Use ${dialectKinds[slotIndex(dialectKinds.length, seed, 503, global)]} spelling and idiom.`
					: '';
			const factKind =
				style === 'facts'
					? ` Centre it on ${protectedKinds[slotIndex(protectedKinds.length, seed, 607, global)]}.`
					: '';
			const errorKind =
				task === 'grammar' || task === 'protected'
					? ` Error type "${styledGrammarErrors[slotIndex(styledGrammarErrors.length, seed, 809, global)]}".`
					: '';
			return `Example ${index + 1}: ${category.name} topic "${topic}"; actor "${actor}"; construction "${form}".${dialect}${factKind}${errorKind}`;
		});
		const focus =
			task === 'wrongWord'
				? `CORRECT output word → WRONG input word, in example order: ${rotate(expandedConfusedKinds, confusedStart, count).join('; ')}.`
				: '';
		const lengthNote =
			task === 'clean' && style === 'fragment'
				? 'Both messages are one line of 3 to 9 words'
				: 'Both messages are one line of 6 to 28 words';
		const userPrompt = [
			`Create exactly ${count} synthetic examples for task "${task}" in style "${style}" in batch ${batch}. Use the topics and constructions as starting points. Actor labels describe the context; write in a real person's voice rather than copying role labels into the text. Use times and dates only when meaningful, never as arbitrary labels. If one clashes with the task, invent a more plausible situation in the same category and style. Use a single coherent topic per message.`,
			styledToneInstructions[task] ?? taskInstructions[task],
			styleInstructions[style],
			'Styled rules: topics are non-scheduling, so do not make meetings, appointments, timetables, calendars, weekday arrangements or dated arrangements the scenario and invent no date or time unless the facts style requires a data token copied into both messages. Topic, actor and construction must fit naturally together; do not bolt unrelated activities or objects together. Invent fresh verbs, objects and sentence structures for every example; do not merely swap names, numbers or topics in a repeated template. No two examples may begin with the same first three words, and do not default to openings such as I can help, I confirm that, Could you, Please or I just wanted to; use each such opening at most once in the batch and only where the task requires it. Keep perspective, negation, modal force, conditions and qualifications such as only, still or not yet the same in both messages. Do not copy an actor label in as a stock sentence starter; name the actor concretely, speak in first person, or lead with the action or item, varying this across examples. Keep technical and everyday topics separate: technical examples stay with software, devices, data or support, and non-technical examples use no code or software interface topic. Where style and task seem to conflict, the task governs the input and output roles and the style governs scenario and voice within those roles.',
			perExample.join('\n'),
			focus,
			`${lengthNote}, start with a capital letter, use normal sentence case and end in punctuation. Keep error tasks to exactly one unambiguous change in plain wording. For tone tasks use grammatical messages on BOTH sides and add no greeting, closing, promise, reason or new claim beyond the voice change the task requires. Return only {"examples":[{"output":"...","input":"..."}]} with the requested number of pairs.`,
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
