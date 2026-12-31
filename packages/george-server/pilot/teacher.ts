import { setTimeout as delay } from 'node:timers/promises';
import { messages } from './prompts.ts';
import type { Style, Task } from './types.ts';

export type Teacher = {
	model: string;
	reasoning?: 'none' | 'low';
	inputRate: number;
	outputRate: number;
	maxInput: number;
	maxOutput: number;
	budgetNano: number;
};

export const teachers: Record<'qwen' | 'deepseek-none' | 'deepseek-low', Teacher> = {
	qwen: {
		model: 'Qwen/Qwen3-235B-A22B-Instruct-2507',
		inputRate: 90,
		outputRate: 550,
		maxInput: 262144,
		maxOutput: 1536,
		budgetNano: 1_000_000_000,
	},
	'deepseek-none': {
		model: 'deepseek-ai/DeepSeek-V4.1-Flash-1214',
		reasoning: 'none',
		inputRate: 98,
		outputRate: 294,
		maxInput: 16384,
		maxOutput: 1536,
		budgetNano: 150_000_000,
	},
	'deepseek-low': {
		model: 'deepseek-ai/DeepSeek-V4.1-Flash-1214',
		reasoning: 'low',
		inputRate: 98,
		outputRate: 294,
		maxInput: 16384,
		maxOutput: 8192,
		budgetNano: 450_000_000,
	},
};

export function reserveNano(teacher: Teacher) {
	return Math.ceil(
		1.5 * (teacher.maxInput * teacher.inputRate + teacher.maxOutput * teacher.outputRate),
	);
}

export type Usage = { input: number; output: number; costNano: number };
export type Attempt = { task: Task; count: number; usage?: Usage; error?: string };
export type Batch = { task: Task; count: number };
export type Account = {
	reserve(batch: Batch): number;
	settle(id: number, usage: Usage | undefined, error?: string): void;
};

export function exposure(attempts: Attempt[], teacher: Teacher) {
	const reserve = reserveNano(teacher);
	let total = 0;
	for (const { usage } of attempts) {
		if (usage) {
			const minimum = charge(
				{ prompt_tokens: usage.input, completion_tokens: usage.output },
				teacher,
			);
			if (
				!Number.isSafeInteger(usage.costNano) ||
				usage.costNano < minimum.costNano ||
				usage.costNano > reserve
			) {
				throw new Error('Invalid pilot billing ledger.');
			}
		}
		total += usage?.costNano ?? reserve;
	}
	return total;
}

export function pilotAccount(teacher: Teacher, attempts: Attempt[], save: () => void): Account {
	return {
		reserve(batch) {
			if (exposure(attempts, teacher) + reserveNano(teacher) > teacher.budgetNano)
				throw new Error('Pilot spending limit reached.');
			attempts.push({ task: batch.task, count: batch.count });
			save();
			return attempts.length;
		},
		settle(id, usage, error) {
			const attempt = attempts[id - 1];
			if (usage) attempt.usage = usage;
			if (error !== undefined) {
				attempt.error = error;
				save();
			}
		},
	};
}

type ReportedUsage = { prompt_tokens: number; completion_tokens: number; estimated_cost?: number };
function charge(usage: ReportedUsage, teacher: Teacher): Usage {
	const { prompt_tokens: input, completion_tokens: output, estimated_cost: reported } = usage;
	if (
		!Number.isSafeInteger(input) ||
		input < 1 ||
		input > teacher.maxInput ||
		!Number.isSafeInteger(output) ||
		output < 0 ||
		output > teacher.maxOutput ||
		(reported !== undefined && (!Number.isFinite(reported) || reported < 0))
	) {
		throw new Error('Invalid token usage.');
	}
	const costNano = Math.max(
		input * teacher.inputRate + output * teacher.outputRate,
		Math.ceil((reported ?? 0) * 1e9),
	);
	if (costNano > reserveNano(teacher)) throw new Error('Unexpected billing rate.');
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

export type RequestSpec = {
	messages: { role: string; content: string }[];
	response_format: unknown;
	temperature: number;
};

export class MalformedBatchError extends Error {}

export async function requestJson<T>(
	teacher: Teacher,
	batch: Batch,
	account: Account,
	specFor: (attempt: number) => RequestSpec,
	accept: (parsed: unknown) => T | null,
	key: string,
	timeout = 90_000,
): Promise<T> {
	const attempts = 3;
	let malformed = 0;
	for (let retry = 0; retry < attempts; retry++) {
		if (retry) await delay(1000 * 2 ** (retry - 1));
		const id = account.reserve(batch);
		const spec = specFor(id);
		if (
			Buffer.byteLength(JSON.stringify([spec.messages, spec.response_format])) + 512 >
			teacher.maxInput
		) {
			account.settle(id, undefined, 'prompt too large');
			throw new Error('Prompt too large for teacher.');
		}
		const body = JSON.stringify({
			model: teacher.model,
			messages: spec.messages,
			max_tokens: teacher.maxOutput,
			reasoning_effort: teacher.reasoning,
			temperature: spec.temperature,
			stream: false,
			response_format: spec.response_format,
		});
		let response: Response;
		try {
			response = await fetch('https://api.deepinfra.com/v1/openai/chat/completions', {
				method: 'POST',
				redirect: 'error',
				headers: { Authorization: `Bearer ${key}`, 'Content-Type': 'application/json' },
				body,
				signal: AbortSignal.timeout(timeout),
			});
		} catch {
			account.settle(id, undefined, 'transport');
			continue;
		}
		if (!response.ok) {
			const error = `HTTP ${response.status}`;
			account.settle(id, undefined, error);
			await response.body?.cancel();
			if ([408, 429, 500, 502, 503, 504].includes(response.status)) continue;
			throw new Error(`DeepInfra returned ${error}.`);
		}
		let answer: unknown;
		try {
			answer = await response.json();
		} catch {
			account.settle(id, undefined, 'invalid response');
			continue;
		}
		const { choices, usage, model } = answer as {
			choices: { finish_reason: string; message: { content: string } }[];
			usage: ReportedUsage;
			model: string;
		};
		if (model !== teacher.model || !usage) {
			account.settle(id, undefined, 'invalid response');
			throw new Error('Unconfirmed teacher or usage. Stopping.');
		}
		let charged: Usage;
		try {
			charged = charge(usage, teacher);
		} catch (error) {
			account.settle(id, undefined, error instanceof Error ? error.message : 'invalid response');
			throw error;
		}
		const choice = choices?.[0];
		let error: string | undefined;
		let result: T | null = null;
		if (choice?.finish_reason === 'stop' && typeof choice.message?.content === 'string') {
			let parsed: unknown = null;
			try {
				parsed = JSON.parse(choice.message.content);
			} catch {
				error = 'invalid JSON';
			}
			result = accept(parsed);
		}
		if (result !== null) {
			account.settle(id, charged);
			return result;
		}
		account.settle(id, charged, error ?? 'incomplete batch');
		malformed++;
	}
	if (malformed === attempts) throw new MalformedBatchError('Teacher retry limit reached.');
	throw new Error('Teacher retry limit reached.');
}

export async function requestBatch(
	batch: Batch & { style?: Style; seed?: number },
	account: Account,
	teacher: Teacher,
	key: string,
) {
	return requestJson(
		teacher,
		batch,
		account,
		(attempt) => ({
			messages: messages(batch.task, batch.count, batch.seed ?? attempt, batch.style),
			response_format: responseFormat,
			temperature: 0.85,
		}),
		(parsed) => {
			if (parsed === null || typeof parsed !== 'object' || !('examples' in parsed)) return null;
			const examples: unknown = parsed.examples;
			return Array.isArray(examples) && examples.length > 0 && examples.length <= batch.count
				? (examples as unknown[])
				: null;
		},
		key,
	);
}
