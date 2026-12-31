import type { Candidate, Task } from './types.ts';

type Side = 'input' | 'output';
type Scope = { total: number; counts: Map<string, number> };
type SideReport = {
	total: number;
	allowed: number;
	top: { opening: string; count: number; allowed: number; excess: number }[];
};
type ScopeReport = Record<Side, SideReport>;
type Report = { overall: ScopeReport; tasks: Partial<Record<Task, ScopeReport>> };

const sides: Side[] = ['input', 'output'];
const taskShare = 0.02;
const taskMinimum = 4;
const overallShare = 0.005;
const overallMinimum = 8;
const assistance = /\b(?:help(?:ing)?|lend (?:me |us )?a hand|assist(?:ing|ance)?)\b/i;
const numbers =
	/\d|^(?:zero|one|two|three|four|five|six|seven|eight|nine|ten|eleven|twelve|dozen|\w+teen|twenty|thirty|forty|fifty|sixty|seventy|eighty|ninety|hundred|thousand|million|billion)$/;

function newScopes(): Record<Side, Scope> {
	return {
		input: { total: 0, counts: new Map() },
		output: { total: 0, counts: new Map() },
	};
}

function opening(text: string): string | null {
	const words =
		text
			.normalize('NFKC')
			.replace(/(?<=\d),(?=\d)|['’]/g, '')
			.match(/[\p{L}\p{N}]+/gu) ?? [];
	if (words.length < 3) return null;
	return words
		.slice(0, 3)
		.map((word) => {
			const lower = word.toLowerCase();
			return numbers.test(lower) ? '#' : lower;
		})
		.join(' ');
}

function openings(row: Candidate): Record<Side, string | null> {
	const input = opening(row.input);
	return { input, output: row.output === row.input ? input : opening(row.output) };
}

function withoutCourtesyWrappers(text: string): string {
	return text
		.toLowerCase()
		.replace(/\b(?:(?:would|could) you (?:please |kindly )?|please |kindly )/g, '')
		.replace(/[?.!,;:]/g, '')
		.replace(/ +/g, ' ')
		.trim();
}

function allowed(total: number, share: number, minimum: number): number {
	return Math.max(minimum, Math.floor(share * total));
}

function increment(scope: Scope, key: string): void {
	scope.total += 1;
	scope.counts.set(key, (scope.counts.get(key) ?? 0) + 1);
}

function decrement(scope: Scope, key: string): boolean {
	const count = scope.counts.get(key) ?? 0;
	if (!count) return false;
	if (count === 1) scope.counts.delete(key);
	else scope.counts.set(key, count - 1);
	scope.total -= 1;
	return true;
}

function sideReport(scope: Scope, share: number, minimum: number): SideReport {
	const limit = allowed(scope.total, share, minimum);
	const top = [...scope.counts.entries()]
		.sort(
			(left, right) => right[1] - left[1] || (left[0] < right[0] ? -1 : left[0] > right[0] ? 1 : 0),
		)
		.slice(0, 10)
		.map(([key, count]) => ({
			opening: key,
			count,
			allowed: limit,
			excess: Math.max(0, count - limit),
		}));
	return { total: scope.total, allowed: limit, top };
}

function scopeReport(scopes: Record<Side, Scope>, share: number, minimum: number): ScopeReport {
	return {
		input: sideReport(scopes.input, share, minimum),
		output: sideReport(scopes.output, share, minimum),
	};
}

export function createDiversityIndex() {
	const overall = newScopes();
	const tasks = new Map<Task, Record<Side, Scope>>();
	return {
		add(row: Candidate): void {
			let scopes = tasks.get(row.task);
			if (!scopes) {
				scopes = newScopes();
				tasks.set(row.task, scopes);
			}
			const keys = openings(row);
			for (const side of sides) {
				const key = keys[side];
				if (!key) continue;
				increment(overall[side], key);
				increment(scopes[side], key);
			}
		},
		remove(row: Candidate): void {
			const scopes = tasks.get(row.task);
			if (!scopes) return;
			const keys = openings(row);
			for (const side of sides) {
				const key = keys[side];
				if (key && decrement(scopes[side], key)) decrement(overall[side], key);
			}
			if (!scopes.input.total && !scopes.output.total) tasks.delete(row.task);
		},
		issue(
			row: Candidate,
		): 'repeated_opening' | 'courtesy_template' | 'padding_template' | 'added_assistance' | null {
			if (
				(row.task === 'shorter' || row.task === 'clearer') &&
				/\b(?:carr(?:y|ies|ied|ying) out (?:a |the )?\w+ing of|performed the \w+ing of|the act of \w+ing|undertook the \w+ing of|did (?:a|the) \w+ing of|the reason (?:for|why).{2,60}is because|and that is (?:how|why) the)\b/i.test(
					row.input,
				)
			) {
				return 'padding_template';
			}
			if (row.task === 'friendlier') {
				if (
					assistance.test(row.output) &&
					!assistance.test(row.input) &&
					!/\b(?:with (?:me|us)|together)\b/i.test(row.input)
				)
					return 'added_assistance';
				if (withoutCourtesyWrappers(row.input) === withoutCourtesyWrappers(row.output))
					return 'courtesy_template';
			}
			const scopes = tasks.get(row.task);
			const keys = openings(row);
			for (const side of sides) {
				const key = keys[side];
				if (!key) continue;
				const task = scopes?.[side];
				if ((task?.counts.get(key) ?? 0) + 1 > allowed(task?.total ?? 0, taskShare, taskMinimum)) {
					return 'repeated_opening';
				}
				if (
					(overall[side].counts.get(key) ?? 0) + 1 >
					allowed(overall[side].total, overallShare, overallMinimum)
				) {
					return 'repeated_opening';
				}
			}
			return null;
		},
		report(): Report {
			const byTask: Report['tasks'] = {};
			for (const [task, scopes] of tasks)
				byTask[task] = scopeReport(scopes, taskShare, taskMinimum);
			return { overall: scopeReport(overall, overallShare, overallMinimum), tasks: byTask };
		},
	};
}
