import type { Row } from './types.ts';

export type Verdict =
	| 'approve'
	| 'incorrect'
	| 'ambiguous'
	| 'meaning'
	| 'style'
	| 'duplicate'
	| 'unsafe';

const verdicts: Record<string, true> = {
	approve: true,
	incorrect: true,
	ambiguous: true,
	meaning: true,
	style: true,
	duplicate: true,
	unsafe: true,
};
const prototypeKey = /^(?:__proto__|constructor|prototype)$/;

export function parseReview(rows: readonly Row[], raw: unknown): Record<string, Verdict> {
	if (!Array.isArray(rows) || rows.length === 0) throw new Error('review rows are invalid');
	const ids = new Set<string>();
	for (const row of rows) {
		if (row === null || typeof row !== 'object' || Array.isArray(row))
			throw new Error('review rows are invalid');
		const id: unknown = row.id;
		if (typeof id !== 'string' || id.length === 0 || prototypeKey.test(id) || ids.has(id)) {
			throw new Error('review rows are invalid');
		}
		ids.add(id);
	}
	let source: unknown = raw;
	if (typeof source === 'string') {
		try {
			source = JSON.parse(source);
		} catch {
			throw new Error('review verdicts are invalid');
		}
	}
	if (source === null || typeof source !== 'object' || Array.isArray(source)) {
		throw new Error('review verdicts are invalid');
	}
	const prototype: unknown = Object.getPrototypeOf(source);
	if (prototype !== Object.prototype && prototype !== null)
		throw new Error('review verdicts are invalid');
	const keys = Reflect.ownKeys(source);
	if (keys.length !== ids.size) throw new Error('review verdicts are invalid');
	const result: Record<string, Verdict> = {};
	for (const id of ids) {
		const descriptor = Object.getOwnPropertyDescriptor(source, id);
		if (!descriptor || !('value' in descriptor) || !descriptor.enumerable) {
			throw new Error('review verdicts are invalid');
		}
		const value: unknown = descriptor.value;
		if (typeof value !== 'string' || !Object.hasOwn(verdicts, value))
			throw new Error('review verdicts are invalid');
		result[id] = value as Verdict;
	}
	return result;
}
