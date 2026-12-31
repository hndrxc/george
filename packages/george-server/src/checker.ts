import { type ChatMessage, chatCompletion } from './chat.ts';
import { wordDiff } from './diff.ts';
import { isSafeCorrection } from './filters.ts';
import type { Check, Edit } from './types.ts';

const promptVersion = 3;
export const defaultPrompt = `Fix grammar, wrong words and clearly awkward phrasing in SENTENCE.
Keep the meaning, tone and wording. Prefer no change over a doubtful one.
PREVIOUS is context only. Return only the corrected sentence.
A valid sentence MUST be copied exactly. Most inputs have no error. If there is no clear error, return the input SENTENCE without changing any characters. Do not polish, paraphrase, substitute synonyms, move phrases, or alter optional punctuation, spacing, or capitalization. Only correct a word if it is actually wrong in context. You may split an obvious run-on into two sentences.`;

export const strictPrompt =
	'Proofread SENTENCE for definite English errors only. Return just SENTENCE, exactly as given unless it contains a demonstrable grammar, spelling or wrong-word error. Make the smallest necessary correction. Informal writing, singular they, technical terms, names, contractions, stylistic choices, and regional variants are valid. Never improve style or optional punctuation. If unsure, copy it unchanged. PREVIOUS is context only.';

const possessive = /\b(?:my|mine|your|yours|his|her|hers|its|our|ours|their|theirs)\b(?!['’])/i;

function changesOwner(text: string, { start, end, replacement }: Edit): boolean {
	const changed = possessive.exec(replacement);
	if (!changed) return false;
	const original = possessive.exec(text.slice(start, end));
	return original !== null && original[0].toLowerCase() !== changed[0].toLowerCase();
}

export function checkerMessages(prompt: string, before: string, text: string): ChatMessage[] {
	return [
		{ role: 'system', content: prompt },
		{ role: 'user', content: JSON.stringify({ PREVIOUS: before, SENTENCE: text }) },
	];
}

async function correct(
	model: string,
	prompt: string,
	before: string,
	text: string,
): Promise<string | null> {
	return chatCompletion(model, checkerMessages(prompt, before, text));
}

export function createChecker(
	model: string,
	prompt = model === 'gemma4:e2b-it-qat' ? strictPrompt : defaultPrompt,
): Check {
	const cache = new Map<string, Promise<Edit[]>>();

	const keyFor = (before: string, text: string) =>
		JSON.stringify([model, promptVersion, before, text]);

	function remember(key: string, result: Promise<Edit[]>) {
		cache.delete(key);
		cache.set(key, result);
		if (cache.size > 256) {
			const oldest = cache.keys().next();
			if (!oldest.done) cache.delete(oldest.value);
		}
	}

	return ({ before = '', text }) => {
		const key = keyFor(before, text);
		const cached = cache.get(key);
		if (cached) return cached;

		const request: Promise<Edit[]> = correct(model, prompt, before, text)
			.then((corrected) => {
				if (
					cache.get(key) !== request ||
					corrected === null ||
					!isSafeCorrection(text, corrected)
				) {
					return [];
				}
				const edits = wordDiff(text, corrected);
				if (
					!edits?.some(
						({ start, end, replacement }) => replacement.trim() || text.slice(start, end).trim(),
					) ||
					edits.some((edit) => changesOwner(text, edit))
				) {
					return [];
				}
				remember(keyFor(before, corrected), Promise.resolve([]));
				return edits;
			})
			.catch((error: unknown) => {
				if (cache.get(key) === request) cache.delete(key);
				throw error;
			});
		remember(key, request);
		return request;
	};
}
