import type { BrowserContext, Page } from '@playwright/test';
import type { ModelEdit, ModelSentence } from '../src/protocol';
import { expect } from './fixtures';

export function desertEdits(sentence: ModelSentence): ModelEdit[] {
	const edits: ModelEdit[] = [];
	for (const match of sentence.text.matchAll(/desert/g)) {
		edits.push({ start: match.index, end: match.index + 6, replacement: 'dessert' });
	}
	return edits;
}

export async function installModel(
	context: BrowserContext,
	options: {
		hold?: boolean;
		abort?: boolean;
		respond?: (sentence: ModelSentence) => ModelEdit[];
	} = {},
) {
	const requests: { model?: string; sentences: ModelSentence[] }[] = [];
	const gate = Promise.withResolvers<void>();
	const respond = options.respond ?? desertEdits;
	await context.route('http://127.0.0.1:4747/v1/check', async (route) => {
		const request = route.request();
		const headers = {
			'access-control-allow-origin': request.headers().origin,
			'access-control-allow-methods': 'POST',
			'access-control-allow-headers': 'content-type',
		};
		if (request.method() === 'OPTIONS') return route.fulfill({ status: 204, headers });
		const body: (typeof requests)[number] = request.postDataJSON();
		requests.push(body);
		if (options.abort) return route.abort();
		if (options.hold) await gate.promise;
		const results = body.sentences.map((sentence) => ({
			id: sentence.id,
			edits: respond(sentence),
		}));
		await route.fulfill({ headers, json: { results } });
	});
	return {
		requests,
		sentences: () => requests.flatMap(({ sentences }) => sentences),
		release: () => gate.resolve(),
	};
}

export async function waitForRequest(
	stub: { sentences: () => ModelSentence[] },
	predicate: (sentence: ModelSentence) => boolean,
) {
	await expect
		.poll(() => stub.sentences().some(predicate), { timeout: 10000, intervals: [100] })
		.toBe(true);
}

export function highlight(page: Page, text: string) {
	return page.locator(`#harper-highlight[data-problem-text="${text}"]`);
}
