export function latency(times: number[]): { medianMs: number | null; p95Ms: number | null } {
	if (!times.length) return { medianMs: null, p95Ms: null };
	const sorted = [...times].sort((a, b) => a - b);
	const middle = Math.floor(sorted.length / 2);
	const median = sorted.length % 2 ? sorted[middle] : (sorted[middle - 1] + sorted[middle]) / 2;
	return {
		medianMs: Math.round(median),
		p95Ms: Math.round(sorted[Math.ceil((sorted.length * 95) / 100) - 1]),
	};
}

export function correctionMetrics(
	samples: readonly {
		id: string;
		expected?: string;
		accept?: string[];
		corrected: string | null;
		text: string;
		ms: number;
	}[],
) {
	let clean = 0;
	let errors = 0;
	let validClean = 0;
	let exact = 0;
	const flagged: string[] = [];
	const missed: string[] = [];
	const different: string[] = [];
	const failed: string[] = [];
	const times: number[] = [];
	for (const { id, expected, accept, corrected, text, ms } of samples) {
		if (!expected) clean++;
		else errors++;
		if (corrected === null) {
			failed.push(id);
			continue;
		}
		times.push(ms);
		if (!expected) {
			validClean++;
			if (corrected !== text) flagged.push(id);
		} else if (corrected === expected || accept?.includes(corrected)) exact++;
		else if (corrected === text) missed.push(id);
		else different.push(id);
	}
	const { medianMs, p95Ms } = latency(times);
	return {
		clean,
		errors,
		flagged,
		flaggedPercent: validClean ? Number(((100 * flagged.length) / validClean).toFixed(2)) : null,
		exact,
		missed,
		different,
		failed,
		medianMs,
		p95Ms,
		meetsTargets:
			!failed.length &&
			validClean > 0 &&
			flagged.length / validClean < 0.02 &&
			medianMs !== null &&
			medianMs < 500,
	};
}
