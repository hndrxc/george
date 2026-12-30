import assert from 'node:assert/strict';
import test from 'node:test';
import { correctionMetrics, latency } from '../eval/metrics.ts';

function cleanSamples(total: number, flaggedCount: number, ms = 100) {
	return Array.from({ length: total }, (_, i) => ({
		id: `clean-${i + 1}`,
		text: 'Good.',
		corrected: i < flaggedCount ? 'Good' : 'Good.',
		ms,
	}));
}

test('latency returns nulls for no warm samples', () => {
	assert.deepEqual(latency([]), { medianMs: null, p95Ms: null });
});

test('latency sorts a copy, averages the middle two, rounds, and uses nearest-rank p95', () => {
	const odd = [300, 100, 200];
	assert.deepEqual(latency(odd), { medianMs: 200, p95Ms: 300 });
	assert.deepEqual(odd, [300, 100, 200]);
	assert.deepEqual(latency([201, 100]), { medianMs: 151, p95Ms: 201 });
	assert.deepEqual(latency(Array.from({ length: 20 }, (_, i) => (20 - i) * 10)), {
		medianMs: 105,
		p95Ms: 190,
	});
	assert.deepEqual(latency([100.25, 100.75]), { medianMs: 101, p95Ms: 101 });
});

test('correctionMetrics returns empty results for no samples', () => {
	assert.deepEqual(correctionMetrics([]), {
		clean: 0,
		errors: 0,
		flagged: [],
		flaggedPercent: null,
		exact: 0,
		missed: [],
		different: [],
		failed: [],
		medianMs: null,
		p95Ms: null,
		meetsTargets: false,
	});
});

test('correctionMetrics counts all failures without latency or a clean rate', () => {
	assert.deepEqual(
		correctionMetrics([
			{ id: 'clean-failed', text: 'Good.', corrected: null, ms: 10 },
			{
				id: 'error-failed',
				text: 'I goes.',
				expected: 'I go.',
				corrected: null,
				ms: 20,
			},
			{ id: 'clean-failed-2', text: 'Good.', corrected: null, ms: 30 },
		]),
		{
			clean: 2,
			errors: 1,
			flagged: [],
			flaggedPercent: null,
			exact: 0,
			missed: [],
			different: [],
			failed: ['clean-failed', 'error-failed', 'clean-failed-2'],
			medianMs: null,
			p95Ms: null,
			meetsTargets: false,
		},
	);
});

test('correctionMetrics classifies exact, missed, different, and flagged samples by id only', () => {
	assert.deepEqual(
		correctionMetrics([
			{ id: 'clean-ok', text: 'Good.', corrected: 'Good.', ms: 100 },
			{ id: 'clean-flagged', text: 'Good', corrected: 'Good.', ms: 200 },
			{
				id: 'error-exact',
				text: 'I goes.',
				expected: 'I go.',
				corrected: 'I go.',
				ms: 300,
			},
			{
				id: 'error-missed',
				text: 'I goes.',
				expected: 'I go.',
				corrected: 'I goes.',
				ms: 400,
			},
			{
				id: 'error-different',
				text: 'I goes.',
				expected: 'I go.',
				corrected: 'I went.',
				ms: 500,
			},
		]),
		{
			clean: 2,
			errors: 3,
			flagged: ['clean-flagged'],
			flaggedPercent: 50,
			exact: 1,
			missed: ['error-missed'],
			different: ['error-different'],
			failed: [],
			medianMs: 300,
			p95Ms: 500,
			meetsTargets: false,
		},
	);
});

test('correctionMetrics excludes failures from latency and the clean denominator but never passes with failures', () => {
	assert.deepEqual(
		correctionMetrics([
			{ id: 'clean-ok-1', text: 'Good.', corrected: 'Good.', ms: 100 },
			{ id: 'clean-ok-2', text: 'Good.', corrected: 'Good.', ms: 300 },
			{ id: 'clean-failed', text: 'Good.', corrected: null, ms: 10000 },
			{
				id: 'error-exact',
				text: 'I goes.',
				expected: 'I go.',
				corrected: 'I go.',
				ms: 200,
			},
			{
				id: 'error-failed',
				text: 'I goes.',
				expected: 'I go.',
				corrected: null,
				ms: 10000,
			},
		]),
		{
			clean: 3,
			errors: 2,
			flagged: [],
			flaggedPercent: 0,
			exact: 1,
			missed: [],
			different: [],
			failed: ['clean-failed', 'error-failed'],
			medianMs: 200,
			p95Ms: 300,
			meetsTargets: false,
		},
	);
});

test('correctionMetrics does not pass without a valid clean sample', () => {
	assert.deepEqual(
		correctionMetrics([
			{
				id: 'error-exact',
				text: 'I goes.',
				expected: 'I go.',
				corrected: 'I go.',
				ms: 100,
			},
		]),
		{
			clean: 0,
			errors: 1,
			flagged: [],
			flaggedPercent: null,
			exact: 1,
			missed: [],
			different: [],
			failed: [],
			medianMs: 100,
			p95Ms: 100,
			meetsTargets: false,
		},
	);
});

test('correctionMetrics compares the raw flagged rate to the 2% target', () => {
	const below = correctionMetrics(cleanSamples(451, 9));
	assert.equal(below.flaggedPercent, 2);
	assert.equal(below.meetsTargets, true);

	const at = correctionMetrics(cleanSamples(50, 1));
	assert.equal(at.flaggedPercent, 2);
	assert.equal(at.meetsTargets, false);
});

test('correctionMetrics requires a warm median below 500ms', () => {
	assert.equal(correctionMetrics(cleanSamples(1, 0, 499)).meetsTargets, true);
	assert.equal(correctionMetrics(cleanSamples(1, 0, 500)).meetsTargets, false);
	assert.equal(correctionMetrics(cleanSamples(1, 0, 499.6)).medianMs, 500);
	assert.equal(correctionMetrics(cleanSamples(1, 0, 499.6)).meetsTargets, false);
});
