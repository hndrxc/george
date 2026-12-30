export type ChatMessage = {
	role: string;
	content: string;
};

export type ChatOptions = {
	temperature?: number;
	seed?: number;
};

export async function chatCompletion(
	model: string,
	messages: readonly ChatMessage[],
	options: ChatOptions = {},
): Promise<string | null> {
	const response = await fetch('http://127.0.0.1:11434/api/chat', {
		method: 'POST',
		redirect: 'error',
		signal: AbortSignal.timeout(120_000),
		headers: { 'Content-Type': 'application/json' },
		body: JSON.stringify({
			model,
			messages,
			think: false,
			stream: false,
			keep_alive: '30m',
			options: {
				temperature: options.temperature ?? 0,
				...(options.seed === undefined ? {} : { seed: options.seed }),
				num_ctx: 2048,
				num_predict: 512,
			},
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
	const content = result.message.content;
	return result.done_reason === 'stop' && content.length <= 2000 ? content : null;
}
