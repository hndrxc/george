import { createChecker } from './checker.ts';
import { createGeorgeServer } from './server.ts';

const extensionId = process.env.GEORGE_EXTENSION_ID;
if (!extensionId || !/^[a-p]{32}$/.test(extensionId)) {
	throw new Error('Set GEORGE_EXTENSION_ID to the 32-letter ID from chrome://extensions.');
}

const model = process.env.GEORGE_MODEL ?? 'qwen3.5:4b';
if (!/^[a-z0-9][a-z0-9._-]*(:[a-z0-9][a-z0-9._-]*)?$/i.test(model) || /cloud$/i.test(model)) {
	throw new Error('GEORGE_MODEL must name a local Ollama model.');
}

const server = createGeorgeServer(extensionId, createChecker(model));
server.listen(4747, '127.0.0.1', () => {
	console.log('George listening on http://127.0.0.1:4747');
});
