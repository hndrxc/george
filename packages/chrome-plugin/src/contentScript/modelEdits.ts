import { SuggestionKind } from 'harper.js';
import type { UnpackedLint } from 'lint-framework';
import type { ModelEdit } from '../protocol';

const words = new Intl.Segmenter('en', { granularity: 'word' });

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
			message_html: 'Suggested by your local model.',
			lint_kind: 'WordChoice',
			lint_kind_pretty: 'Word Choice',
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
