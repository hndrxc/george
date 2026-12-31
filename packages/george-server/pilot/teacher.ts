import { setTimeout as delay } from 'node:timers/promises';
import { messages } from './prompts.ts';
import type { Task } from './types.ts';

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

export async function requestJson<T>(
	teacher: Teacher,
	batch: Batch,
	attempts: Attempt[],
	specFor: (attempt: number) => RequestSpec,
	accept: (parsed: unknown) => T | null,
	save: () => void,
	key: string,
	timeout = 90_000,
): Promise<T> {
	for (let retry = 0; retry <= 2; retry++) {
		if (retry) await delay(1000 * 2 ** (retry - 1));
		if (exposure(attempts, teacher) + reserveNano(teacher) > teacher.budgetNano)
			throw new Error('Pilot spending limit reached.');
		const attempt: Attempt = { ...batch };
		attempts.push(attempt);
		save();
		const spec = specFor(attempts.length);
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
		if (model !== teacher.model || !usage)
			throw new Error('Unconfirmed teacher or usage. Stopping.');
		attempt.usage = charge(usage, teacher);
		const choice = choices?.[0];
		if (choice?.finish_reason === 'stop' && typeof choice.message?.content === 'string') {
			let parsed: unknown = null;
			try {
				parsed = JSON.parse(choice.message.content);
			} catch {
				attempt.error = 'invalid JSON';
			}
			const result = accept(parsed);
			if (result !== null) return result;
		}
		attempt.error ??= 'incomplete batch';
		save();
	}
	throw new Error('Teacher retry limit reached.');
}

export async function requestBatch(
	batch: Batch,
	attempts: Attempt[],
	teacher: Teacher,
	save: () => void,
	key: string,
) {
	return requestJson(
		teacher,
		batch,
		attempts,
		(attempt) => ({
			messages: messages(batch.task, batch.count, attempt),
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
		save,
		key,
	);
}
