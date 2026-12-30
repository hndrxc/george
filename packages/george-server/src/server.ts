import { createServer, type IncomingMessage, type Server } from 'node:http';
import type { Check, Sentence } from './types.ts';

const maxBytes = 128 * 1024;
const jsonHeaders = { 'Content-Type': 'application/json' };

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

async function readBatch(req: IncomingMessage): Promise<Sentence[] | 400 | 413> {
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
		const sentences: unknown = JSON.parse(body + decoder.decode())?.sentences;
		if (!Array.isArray(sentences) || sentences.length > 32 || !sentences.every(isSentence))
			return 400;
		return sentences;
	} catch {
		return 400;
	}
}

export function createGeorgeServer(extensionId: string, check: Check): Server {
	const origin = `chrome-extension://${extensionId}`;
	let queue = Promise.resolve();

	return createServer(async (req, res) => {
		if (req.headers.origin !== origin) return res.writeHead(403).end();
		res.setHeader('Access-Control-Allow-Origin', origin);
		res.setHeader('Cache-Control', 'no-store');

		const method = req.url === '/health' ? 'GET' : req.url === '/v1/check' ? 'POST' : null;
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

		const sentences = await readBatch(req);
		if (sentences === 413) return res.writeHead(413, { Connection: 'close' }).end();
		if (sentences === 400) return res.writeHead(400).end();

		queue = queue.then(async () => {
			const results = [];
			try {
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
