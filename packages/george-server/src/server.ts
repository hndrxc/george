import { createServer, type IncomingMessage, type Server } from 'node:http';
import { createChecker } from './checker.ts';
import { createRewriter, type Rewrite, type RewriteInput, rewriteTones } from './rewrite.ts';
import type { Check, Sentence } from './types.ts';

export type GeorgeServerOptions = {
	defaultModel?: string;
	checkForModel?: (model: string) => Check;
	rewriteForModel?: (model: string) => Rewrite;
	ollamaPort?: number;
	ollamaTimeoutMs?: number;
};

const maxBytes = 128 * 1024;
const allowedModels = new Set(['qwen3.5:2b', 'qwen3.5:4b', 'qwen3.5:4b-q8_0', 'gemma4:e2b-it-qat']);
const jsonHeaders = { 'Content-Type': 'application/json' };
const routes: Record<string, string> = {
	'/health': 'GET',
	'/v1/check': 'POST',
	'/v1/status': 'POST',
	'/v1/rewrite': 'POST',
};

function isSentence(value: unknown): value is Sentence {
	return (
		typeof value === 'object' &&
		value !== null &&
		'id' in value &&
		typeof value.id === 'string' &&
		'text' in value &&
		typeof value.text === 'string' &&
		value.text.length <= 1600 &&
		(!('before' in value) || (typeof value.before === 'string' && value.before.length <= 1000))
	);
}

function parseRewrite(body: {
	text?: unknown;
	tone?: unknown;
	attempt?: unknown;
}): RewriteInput | null {
	const { text, tone } = body;
	const attempt = body.attempt === undefined ? 0 : body.attempt;
	if (
		typeof text !== 'string' ||
		text.length === 0 ||
		text.length > 1600 ||
		text.trim() !== text ||
		typeof tone !== 'string' ||
		!(rewriteTones as readonly string[]).includes(tone) ||
		typeof attempt !== 'number' ||
		!Number.isInteger(attempt) ||
		attempt < 0 ||
		attempt > 100
	) {
		return null;
	}
	return { text, tone: tone as RewriteInput['tone'], attempt };
}

async function readBody(
	req: IncomingMessage,
): Promise<
	| { model?: string; sentences?: unknown; text?: unknown; tone?: unknown; attempt?: unknown }
	| 400
	| 413
> {
	if (Number(req.headers['content-length']) > maxBytes) return 413;

	const decoder = new TextDecoder('utf-8', { fatal: true });
	let body = '';
	let bytes = 0;
	try {
		for await (const chunk of req.iterator({ destroyOnReturn: false })) {
			bytes += chunk.length;
			if (bytes > maxBytes) return 413;
			body += decoder.decode(chunk, { stream: true });
		}
		const data = JSON.parse(body + decoder.decode());
		if (!data || typeof data !== 'object' || Array.isArray(data)) return 400;
		if (data.model !== undefined && !allowedModels.has(data.model)) return 400;
		return data;
	} catch {
		return 400;
	}
}

async function statusFor(model: string, options: GeorgeServerOptions) {
	const offline = { ollama: false, model, available: false };
	try {
		const response = await fetch(`http://127.0.0.1:${options.ollamaPort ?? 11434}/api/tags`, {
			redirect: 'error',
			signal: AbortSignal.timeout(options.ollamaTimeoutMs ?? 2000),
		});
		if (!response.ok) return offline;
		const { models } = (await response.json()) as { models?: unknown };
		if (!Array.isArray(models)) return offline;
		const name = model.includes(':') ? model : `${model}:latest`;
		return { ollama: true, model, available: models.some((entry) => entry?.name === name) };
	} catch {
		return offline;
	}
}

export function createGeorgeServer(extensionId: string, options: GeorgeServerOptions = {}): Server {
	const origin = `chrome-extension://${extensionId}`;
	const defaultModel = options.defaultModel ?? 'qwen3.5:2b';
	const checkForModel = options.checkForModel ?? createChecker;
	const rewriteForModel = options.rewriteForModel ?? createRewriter;
	const checkers = new Map<string, Check>();
	const rewriters = new Map<string, Rewrite>();
	let queue = Promise.resolve();

	return createServer(async (req, res) => {
		if (req.headers.origin !== origin) return res.writeHead(403).end();
		res.setHeader('Access-Control-Allow-Origin', origin);
		res.setHeader('Cache-Control', 'no-store');

		const method = routes[req.url ?? ''];
		if (!method) return res.writeHead(404).end();
		if (req.method === 'OPTIONS') {
			const headers = req.headers['access-control-request-headers'];
			if (
				req.headers['access-control-request-method'] !== method ||
				(headers !== undefined && headers.toLowerCase() !== 'content-type')
			) {
				return res.writeHead(403).end();
			}
			return res
				.writeHead(204, {
					'Access-Control-Allow-Methods': method,
					'Access-Control-Allow-Headers': 'Content-Type',
				})
				.end();
		}
		if (req.method !== method) return res.writeHead(405, { Allow: method }).end();
		if (method === 'GET') return res.writeHead(200, jsonHeaders).end('{"ok":true}');
		if (!/^application\/json\s*(?:;|$)/i.test(req.headers['content-type'] ?? '')) {
			return res.writeHead(415).end();
		}

		const body = await readBody(req);
		if (body === 413) return res.writeHead(413, { Connection: 'close' }).end();
		if (body === 400) return res.writeHead(400).end();
		const model = body.model ?? defaultModel;
		if (req.url === '/v1/status') {
			const status = await statusFor(model, options);
			return res.writeHead(200, jsonHeaders).end(JSON.stringify(status));
		}
		if (req.url === '/v1/rewrite') {
			const input = parseRewrite(body);
			if (!input) return res.writeHead(400).end();
			queue = queue.then(async () => {
				try {
					let rewrite = rewriters.get(model);
					if (!rewrite) {
						rewrite = rewriteForModel(model);
						rewriters.set(model, rewrite);
					}
					const rewritten = await rewrite(input);
					if (res.destroyed) return;
					res.writeHead(200, jsonHeaders).end(JSON.stringify({ rewrite: rewritten ?? null }));
				} catch {
					if (!res.destroyed) res.writeHead(503).end();
				}
			});
			return;
		}
		const { sentences } = body;
		if (!Array.isArray(sentences) || sentences.length > 32 || !sentences.every(isSentence)) {
			return res.writeHead(400).end();
		}

		queue = queue.then(async () => {
			const results = [];
			try {
				let check = checkers.get(model);
				if (!check) {
					check = checkForModel(model);
					checkers.set(model, check);
				}
				for (const sentence of sentences) {
					if (res.destroyed) return;
					results.push({ id: sentence.id, edits: await check(sentence) });
				}
				res.writeHead(200, jsonHeaders).end(JSON.stringify({ results }));
			} catch {
				res.writeHead(503).end();
			}
		});
	});
}
