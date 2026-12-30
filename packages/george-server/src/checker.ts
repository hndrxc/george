import { wordDiff } from './diff.ts';
import { isSafeCorrection } from './filters.ts';
import type { Check, Edit } from './types.ts';

const promptVersion = 2;
const prompt = `Fix grammar, wrong words and clearly awkward phrasing in SENTENCE.
Keep the meaning, tone and wording. Prefer no change over a doubtful one.
PREVIOUS is context only. Return only the corrected sentence.
A valid sentence MUST be copied exactly. Most inputs have no error. If there is no clear error, return the input SENTENCE without changing any characters. Do not polish, paraphrase, substitute synonyms, move phrases, or alter optional punctuation, spacing, or capitalization. Only correct a word if it is actually wrong in context.`;

const possessive = /\b(?:my|mine|your|yours|his|her|hers|its|our|ours|their|theirs)\b(?!['’])/i;

function changesOwner(text: string, { start, end, replacement }: Edit): boolean {
	const changed = possessive.exec(replacement);
	if (!changed) return false;
	const original = possessive.exec(text.slice(start, end));
	return original !== null && original[0].toLowerCase() !== changed[0].toLowerCase();
}

async function correct(model: string, before: string, text: string): Promise<string | null> {
	const response = await fetch('http://127.0.0.1:11434/api/chat', {
		method: 'POST',
		redirect: 'error',
		signal: AbortSignal.timeout(120_000),
		headers: { 'Content-Type': 'application/json' },
		body: JSON.stringify({
			model,
			messages: [
				{ role: 'system', content: prompt },
				{ role: 'user', content: JSON.stringify({ PREVIOUS: before, SENTENCE: text }) },
			],
			think: false,
			stream: false,
			keep_alive: '30m',
			options: { temperature: 0, num_ctx: 2048, num_predict: 512 },
		}),
	});
	if (!response.ok) {
		await response.body?.cancel();
		throw new Error('Ollama request failed');
	}

	const result = (await response.json()) as {
		error?: unknown;
		done: boolean;
		done_reason: string;
		message: { role: string; content: string };
	};
	if (
		result?.done !== true ||
		result.error !== undefined ||
		typeof result.done_reason !== 'string' ||
		result.message?.role !== 'assistant' ||
		typeof result.message.content !== 'string'
	) {
		throw new Error('Invalid Ollama response');
	}
	const corrected = result.message.content;
	return result.done_reason === 'stop' && corrected.length <= 2000 ? corrected : null;
}

export function createChecker(model: string): Check {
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

		const request: Promise<Edit[]> = correct(model, before, text)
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
