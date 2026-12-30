import { SuggestionKind } from 'harper.js';
import type { UnpackedLint } from 'lint-framework';
import type { ModelEdit } from '../protocol';

const words = new Intl.Segmenter('en', { granularity: 'word' });

type Reason = Pick<UnpackedLint, 'lint_kind' | 'lint_kind_pretty' | 'message_html'>;

function widenInsertion(
	sentence: string,
	offset: number,
	insertion: string,
): ModelEdit | undefined {
	let previous: number | undefined;
	for (const { index, segment, isWordLike } of words.segment(sentence)) {
		if (!isWordLike) continue;
		const end = index + segment.length;
		if (end <= offset) {
			previous = index;
			if (end === offset) break;
		} else if (index >= offset) {
			return { start: offset, end, replacement: insertion + sentence.slice(offset, end) };
		} else {
			return {
				start: index,
				end,
				replacement: sentence.slice(index, offset) + insertion + sentence.slice(offset, end),
			};
		}
	}
	if (previous !== undefined) {
		return {
			start: previous,
			end: offset,
			replacement: sentence.slice(previous, offset) + insertion,
		};
	}
}

function contextHash(sentence: string, edit: ModelEdit): string {
	let hash = 2166136261;
	for (const value of [sentence, edit.replacement]) {
		for (let i = 0; i < value.length; i++) {
			hash = Math.imul(hash ^ value.charCodeAt(i), 16777619);
		}
	}
	return `-${((Math.imul(hash ^ edit.start, 16777619) ^ edit.end) >>> 0) + 1}`;
}

const agreementForms = [
	['am', 'is', 'are'],
	['was', 'were'],
	['has', 'have'],
	['does', 'do'],
	["isn't", "aren't"],
	["wasn't", "weren't"],
	["hasn't", "haven't"],
	["doesn't", "don't"],
	['go', 'goes'],
	['say', 'says'],
	['make', 'makes'],
	['need', 'needs'],
	['seem', 'seems'],
	['want', 'wants'],
];

function reason(
	lint_kind: Reason['lint_kind'],
	lint_kind_pretty: string,
	message_html: string,
): Reason {
	return { lint_kind, lint_kind_pretty, message_html };
}

function reasonForEdit(sentence: string, { start, end, replacement }: ModelEdit): Reason {
	const from = sentence.slice(start, end).trim();
	const to = replacement.trim();
	const word = /[\p{L}\p{N}]/u;
	if (from === to) return reason('Formatting', 'Spacing', 'Adjust the spacing here.');
	if (/^[.!?]/.test(to) && start > 0 && end < sentence.length && word.test(sentence.slice(end))) {
		return reason('Punctuation', 'Run-on sentence', 'Split this into two sentences.');
	}
	if (!from) {
		return word.test(to)
			? reason('Grammar', 'Missing word', 'Add the missing word.')
			: reason('Punctuation', 'Missing punctuation', 'Add the missing punctuation.');
	}
	const before = from.toLowerCase().replaceAll('’', "'");
	const after = to.toLowerCase().replaceAll('’', "'");
	if (!to) {
		if (!word.test(from))
			return reason('Punctuation', 'Unneeded punctuation', 'Remove this punctuation.');
		const previous = sentence.slice(0, start).trimEnd().split(/\s+/).at(-1);
		const next = sentence.slice(end).trimStart().split(/\s+/, 1)[0];
		return previous?.toLowerCase() === before || next.toLowerCase() === before
			? reason('Repetition', 'Repeated word', 'Remove the repeated word.')
			: reason('Grammar', 'Unneeded word', 'Remove the unneeded word.');
	}
	if (before === after)
		return reason('Capitalization', 'Capitalization', 'Fix the capitalization.');
	if (agreementForms.some((forms) => forms.includes(before) && forms.includes(after))) {
		return reason('Agreement', 'Verb agreement', 'Make the verb agree with its subject.');
	}
	if (before.replace(/\p{P}/gu, '') === after.replace(/\p{P}/gu, '')) {
		return reason('Punctuation', 'Punctuation', 'Adjust the punctuation here.');
	}
	return reason('WordChoice', 'Word Choice', 'Use a different word here.');
}

export function projectEdits(sentence: string, edits: ModelEdit[]): UnpackedLint[] {
	const lints: UnpackedLint[] = [];
	for (const edit of edits) {
		const visible =
			edit.start === edit.end ? widenInsertion(sentence, edit.start, edit.replacement) : edit;
		if (!visible) continue;
		const { start, end, replacement } = visible;
		const problem = sentence.slice(start, end);
		if (problem === replacement) continue;
		lints.push({
			source: sentence,
			span: { start, end },
			problem_text: problem,
			...reasonForEdit(sentence, edit),
			context_hash: contextHash(sentence, edit),
			suggestions: [
				{
					kind: replacement ? SuggestionKind.Replace : SuggestionKind.Remove,
					replacement_text: replacement,
				},
			],
		});
	}
	return lints;
}
