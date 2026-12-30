const textObject = /^\{[ \t\r\n]*"TEXT"[ \t\r\n]*:[ \t\r\n]*("(?:[^"\\]|\\.)*")[ \t\r\n]*\}$/u;
const curly = /^“[^“”]*”$/u;
const unsafe = /(?:(?![\n\t])\p{Cc}|\p{Cs}|\p{Bidi_Control}|[\u200b\u00ad\ufeff])/u;

function jsonString(source: string): string | null {
	try {
		const value: unknown = JSON.parse(source);
		return typeof value === 'string' ? value : null;
	} catch (error) {
		if (error instanceof SyntaxError) return null;
		throw error;
	}
}

export function rewritePayload(original: string, raw: string): string | null {
	if (raw === original) return raw;
	if (unsafe.test(raw)) return null;
	const core = raw.trim();
	const quoted = original.startsWith('"') && original.endsWith('"');
	let decoded: string | null;
	if (core.startsWith('{')) {
		const field = textObject.exec(core);
		if (!field) return null;
		decoded = jsonString(field[1]);
	} else if (core.startsWith('"') && core.endsWith('"')) {
		decoded = jsonString(core);
		if (quoted && !(decoded?.startsWith('"') && decoded.endsWith('"'))) return core;
	} else if (curly.test(core) && !curly.test(original)) {
		decoded = core.slice(1, -1);
	} else {
		return /^\[\s*(?:["[{\d-]|true\b|false\b|null\b|\])/.test(core) ? null : raw;
	}
	if (decoded === null || unsafe.test(decoded)) return null;
	if (decoded.includes('\\') && !original.includes('\\')) return null;
	const inner = decoded.trim();
	if (inner.startsWith('{') || inner.startsWith('[')) return null;
	if (!quoted && inner.startsWith('"') && inner.endsWith('"')) return null;
	if (!curly.test(original) && curly.test(inner)) return null;
	return decoded;
}
