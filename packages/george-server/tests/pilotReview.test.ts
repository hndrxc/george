import assert from 'node:assert/strict';
import { test } from 'node:test';
import { parseReview, type Verdict } from '../pilot/review.ts';
import type { Row } from '../pilot/types.ts';

const rows: Row[] = [
	{
		id: 'clean-001',
		task: 'clean',
		input: 'The meeting starts at nine.',
		output: 'The meeting starts at nine.',
	},
	{
		id: 'grammar-001',
		task: 'grammar',
		input: 'She go to school daily.',
		output: 'She goes to school daily.',
	},
	{
		id: 'protected-001',
		task: 'protected',
		input: 'He have 3_000_000 on 5 May 2026.',
		output: 'He has 3_000_000 on 5 May 2026.',
	},
];

function invalid(run: () => unknown) {
	assert.throws(run, (error: unknown) => error instanceof Error && error.message.length > 0);
}

test('accepts an exact object or JSON-text review covering every pending row', () => {
	const raw = {
		'clean-001': 'approve',
		'grammar-001': 'approve',
		'protected-001': 'approve',
	} as Record<string, Verdict>;
	const parsed = parseReview(rows, raw);
	assert.deepEqual(parsed, raw);
	assert.notEqual(parsed, raw);
	assert.deepEqual(parseReview(rows, JSON.stringify(raw)), raw);
});

test('preserves every non-approve verdict so only approved rows can pass the gate', () => {
	const verdicts: Verdict[] = ['incorrect', 'ambiguous', 'meaning', 'style', 'duplicate', 'unsafe'];
	const gated: Row[] = verdicts.map((_verdict, index) => ({
		id: `row-${index}`,
		task: 'clean',
		input: rows[0].input,
		output: rows[0].output,
	}));
	const raw = Object.fromEntries(verdicts.map((verdict, index) => [`row-${index}`, verdict]));
	const parsed = parseReview(gated, raw);
	assert.deepEqual(parsed, raw);
	assert.equal(Object.values(parsed).filter((verdict) => verdict === 'approve').length, 0);
});

test('fails closed on empty, missing, extra and duplicate coverage', () => {
	const complete = { 'clean-001': 'approve', 'grammar-001': 'approve', 'protected-001': 'approve' };
	invalid(() => parseReview([], {}));
	invalid(() => parseReview(rows, {}));
	invalid(() => parseReview(rows, { 'clean-001': 'approve', 'grammar-001': 'approve' }));
	invalid(() => parseReview(rows, { ...complete, 'extra-001': 'approve' }));
	invalid(() =>
		parseReview(rows, { 'clean-001': 'approve', 'grammar-001': 'approve', 'other-001': 'approve' }),
	);
	invalid(() => parseReview([rows[0], rows[0]], { 'clean-001': 'approve' }));
	invalid(() => parseReview([{ ...rows[0], id: '' }], { '': 'approve' }));
	invalid(() => parseReview([{ ...rows[0], id: 7 as unknown as string }], {}));
});

test('fails closed on malformed, non-plain and nonfinite verdict values', () => {
	for (const value of [
		'Approve',
		' approve',
		'approve ',
		'approved',
		'',
		1,
		Number.NaN,
		Number.POSITIVE_INFINITY,
		Number.NEGATIVE_INFINITY,
		null,
		true,
		[],
		{},
	]) {
		invalid(() =>
			parseReview(rows, {
				'clean-001': value,
				'grammar-001': 'approve',
				'protected-001': 'approve',
			}),
		);
	}
	for (const raw of [undefined, null, 42, true, [], 'not json', '["approve"]', '"approve"', '']) {
		invalid(() => parseReview(rows, raw));
	}
	class Review {
		'clean-001' = 'approve';
		'grammar-001' = 'approve';
		'protected-001' = 'approve';
	}
	invalid(() => parseReview(rows, new Review()));
	invalid(() =>
		parseReview(
			rows,
			new Map(
				Object.entries({
					'clean-001': 'approve',
					'grammar-001': 'approve',
					'protected-001': 'approve',
				}),
			),
		),
	);
	invalid(() =>
		parseReview(rows, {
			[Symbol('clean-001')]: 'approve',
			'clean-001': 'approve',
			'grammar-001': 'approve',
			'protected-001': 'approve',
		}),
	);
	const accessed = { 'grammar-001': 'approve', 'protected-001': 'approve' } as Record<
		string,
		unknown
	>;
	Object.defineProperty(accessed, 'clean-001', { enumerable: true, get: () => 'approve' });
	invalid(() => parseReview(rows, accessed));
});

test('rejects prototype keys and row ids without polluting prototypes', () => {
	const complete = { 'clean-001': 'approve', 'grammar-001': 'approve', 'protected-001': 'approve' };
	invalid(() =>
		parseReview(
			rows,
			JSON.parse(
				'{"__proto__":{"polluted":true},"clean-001":"approve","grammar-001":"approve","protected-001":"approve"}',
			),
		),
	);
	invalid(() => parseReview(rows, { ...complete, constructor: 'approve' }));
	invalid(() => parseReview(rows, { ...complete, prototype: 'approve' }));
	invalid(() =>
		parseReview([{ ...rows[0], id: '__proto__' }], JSON.parse('{"__proto__":"approve"}')),
	);
	invalid(() => parseReview([{ ...rows[0], id: 'constructor' }], { constructor: 'approve' }));
	assert.equal(({} as Record<string, unknown>).polluted, undefined);
});

test('validation errors do not echo reviewed ids or verdict text', () => {
	assert.throws(
		() =>
			parseReview(rows, {
				'clean-001': 'bogus-verdict',
				'grammar-001': 'approve',
				'protected-001': 'approve',
			}),
		(error: unknown) =>
			error instanceof Error &&
			!error.message.includes('bogus-verdict') &&
			!error.message.includes('clean-001'),
	);
});
