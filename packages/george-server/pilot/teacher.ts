import { setTimeout as delay } from 'node:timers/promises';
import { messages } from './prompts.ts';
import type { Task } from './types.ts';

export const teacher = 'Qwen/Qwen3-235B-A22B-Instruct-2507';
export const budgetNano = 1_000_000_000;
const inputRate = 90;
const outputRate = 550;
const maxTokens = 1536;
const contextLimit = 262144;
export const reserveNano = Math.ceil(1.5 * (contextLimit * inputRate + maxTokens * outputRate));

export type Usage = { input: number; output: number; costNano: number };
export type Attempt = { task: Task; count: number; usage?: Usage; error?: string };
export type Batch = { task: Task; count: number };

export function exposure(attempts: Attempt[]) {
	let total = 0;
	for (const { usage } of attempts) {
		if (usage) {
			const minimum = charge({ prompt_tokens: usage.input, completion_tokens: usage.output });
			if (
				!Number.isSafeInteger(usage.costNano) ||
				usage.costNano < minimum.costNano ||
				usage.costNano > reserveNano
			) {
				throw new Error('Invalid pilot billing ledger.');
			}
		}
		total += usage?.costNano ?? reserveNano;
	}
	return total;
}

type ReportedUsage = { prompt_tokens: number; completion_tokens: number; estimated_cost?: number };
function charge(usage: ReportedUsage): Usage {
	const { prompt_tokens: input, completion_tokens: output, estimated_cost: reported } = usage;
	if (
		!Number.isSafeInteger(input) ||
		input < 1 ||
		input > contextLimit ||
		!Number.isSafeInteger(output) ||
		output < 0 ||
		output > maxTokens ||
		(reported !== undefined && (!Number.isFinite(reported) || reported < 0))
	) {
		throw new Error('Invalid token usage.');
	}
	const costNano = Math.max(
		input * inputRate + output * outputRate,
		Math.ceil((reported ?? 0) * 1e9),
	);
	if (costNano > reserveNano) throw new Error('Unexpected billing rate.');
	return { input, output, costNano };
}

const responseFormat = {
	type: 'json_schema',
	json_schema: {
		name: 'synthetic_examples',
		strict: true,
		schema: {
			type: 'object',
			additionalProperties: false,
			required: ['examples'],
			properties: {
				examples: {
					type: 'array',
					items: {
						type: 'object',
						additionalProperties: false,
						required: ['output', 'input'],
						properties: { output: { type: 'string' }, input: { type: 'string' } },
					},
				},
			},
		},
	},
};

export async function requestBatch(
	batch: Batch,
	attempts: Attempt[],
	save: () => void,
	key: string,
) {
	for (let retry = 0; retry <= 2; retry++) {
		if (retry) await delay(1000 * 2 ** (retry - 1));
		if (exposure(attempts) + reserveNano > budgetNano)
			throw new Error('Pilot spending limit reached.');
		const attempt: Attempt = { ...batch };
		attempts.push(attempt);
		save();
		const body = JSON.stringify({
			model: teacher,
			messages: messages(batch.task, batch.count, attempts.length),
			max_tokens: maxTokens,
			temperature: 0.85,
			stream: false,
			response_format: responseFormat,
		});
		let response: Response;
		try {
			response = await fetch('https://api.deepinfra.com/v1/openai/chat/completions', {
				method: 'POST',
				redirect: 'error',
				headers: { Authorization: `Bearer ${key}`, 'Content-Type': 'application/json' },
				body,
				signal: AbortSignal.timeout(90_000),
			});
		} catch {
			attempt.error = 'transport';
			save();
			continue;
		}
		if (!response.ok) {
			attempt.error = `HTTP ${response.status}`;
			save();
			await response.body?.cancel();
			if ([408, 429, 500, 502, 503, 504].includes(response.status)) continue;
			throw new Error(`DeepInfra returned ${attempt.error}.`);
		}
		let answer: unknown;
		try {
			answer = await response.json();
		} catch {
			attempt.error = 'invalid response';
			save();
			continue;
		}
		const { choices, usage, model } = answer as {
			choices: { finish_reason: string; message: { content: string } }[];
			usage: ReportedUsage;
			model: string;
		};
		if (model !== teacher || !usage) throw new Error('Unconfirmed teacher or usage. Stopping.');
		attempt.usage = charge(usage);
		const choice = choices?.[0];
		if (choice?.finish_reason === 'stop' && typeof choice.message?.content === 'string') {
			let parsed: { examples?: unknown } | null = null;
			try {
				parsed = JSON.parse(choice.message.content);
			} catch {
				attempt.error = 'invalid JSON';
			}
			if (
				Array.isArray(parsed?.examples) &&
				parsed.examples.length > 0 &&
				parsed.examples.length <= batch.count
			) {
				return parsed.examples as unknown[];
			}
		}
		attempt.error ??= 'incomplete batch';
		save();
	}
	throw new Error('Teacher retry limit reached.');
}
