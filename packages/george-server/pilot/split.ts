import { createHash } from 'node:crypto';
import { mix, type Row, type Task } from './types.ts';

type Group = {
	key: string;
	rows: Row[];
	taskCounts: Map<string, number>;
};

const taskOrder = Object.keys(mix) as Task[];
const taskRank = new Map(taskOrder.map((task, index) => [task, index]));

function compareText(a: string, b: string): number {
	return a < b ? -1 : a > b ? 1 : 0;
}

function targets(counts: ReadonlyMap<string, number>): Map<string, number> {
	let total = 0;
	for (const count of counts.values()) total += count;
	const result = new Map<string, number>();
	let assigned = 0;
	for (const [task, count] of counts) {
		const quota = Math.floor(count / 20);
		result.set(task, quota);
		assigned += quota;
	}
	let seats = Math.floor((total + 10) / 20) - assigned;
	const ranked = [...counts.entries()].sort((a, b) => {
		const remainder = (b[1] % 20) - (a[1] % 20);
		if (remainder !== 0) return remainder;
		const order =
			(taskRank.get(a[0] as Task) ?? taskOrder.length) -
			(taskRank.get(b[0] as Task) ?? taskOrder.length);
		return order !== 0 ? order : compareText(a[0], b[0]);
	});
	for (const [task] of ranked) {
		if (seats <= 0) break;
		result.set(task, (result.get(task) ?? 0) + 1);
		seats--;
	}
	return result;
}

export function validationIds(
	rows: readonly Row[],
	groups: ReadonlyMap<string, string>,
): Set<string> {
	const grouped = new Map<string, Row[]>();
	const taskCounts = new Map<string, number>();
	for (const row of rows) {
		taskCounts.set(row.task, (taskCounts.get(row.task) ?? 0) + 1);
		const groupId = groups.get(row.id);
		const key = groupId === undefined ? `row:${row.id}` : `group:${groupId}`;
		const bucket = grouped.get(key);
		if (bucket) bucket.push(row);
		else grouped.set(key, [row]);
	}
	const ordered: Group[] = [];
	for (const bucket of grouped.values()) {
		const members = [...bucket].sort((a, b) => compareText(a.id, b.id));
		const counts = new Map<string, number>();
		for (const row of members) counts.set(row.task, (counts.get(row.task) ?? 0) + 1);
		const key = members.map((row) => row.id).join('\n');
		ordered.push({
			key: createHash('sha256').update(key).digest('hex'),
			rows: members,
			taskCounts: counts,
		});
	}
	ordered.sort((a, b) => {
		const order = compareText(a.key, b.key);
		return order !== 0 ? order : compareText(a.rows[0]?.id ?? '', b.rows[0]?.id ?? '');
	});
	const totalTargets = targets(taskCounts);
	const nonSingletonCounts = new Map<string, number>();
	for (const group of ordered) {
		if (group.rows.length < 2) continue;
		for (const [task, count] of group.taskCounts) {
			nonSingletonCounts.set(task, (nonSingletonCounts.get(task) ?? 0) + count);
		}
	}
	const nonSingletonTargets = targets(nonSingletonCounts);
	for (const [task, quota] of nonSingletonTargets) {
		const cap = totalTargets.get(task) ?? 0;
		if (quota > cap) nonSingletonTargets.set(task, cap);
	}
	const counts = new Map<string, number>();
	for (const task of taskCounts.keys()) counts.set(task, 0);
	const selected = new Set<Group>();
	const fits = (group: Group, quotas: ReadonlyMap<string, number>): boolean => {
		for (const [task, count] of group.taskCounts) {
			if ((counts.get(task) ?? 0) + count > (quotas.get(task) ?? 0)) return false;
		}
		return true;
	};
	const add = (group: Group): void => {
		selected.add(group);
		for (const [task, count] of group.taskCounts) {
			counts.set(task, (counts.get(task) ?? 0) + count);
		}
	};
	const multi = ordered.filter((group) => group.rows.length > 1);
	const single = ordered.filter((group) => group.rows.length === 1);
	for (const group of multi) if (fits(group, nonSingletonTargets)) add(group);
	for (const group of single) if (fits(group, totalTargets)) add(group);
	for (const group of multi) {
		if (!selected.has(group) && fits(group, totalTargets)) add(group);
	}
	for (;;) {
		let best: Group | undefined;
		let bestDelta = 0;
		for (const group of ordered) {
			if (selected.has(group)) continue;
			let delta = 0;
			for (const [task, count] of group.taskCounts) {
				const quota = totalTargets.get(task) ?? 0;
				const current = counts.get(task) ?? 0;
				delta += Math.abs(current + count - quota) - Math.abs(current - quota);
			}
			if (delta < bestDelta) {
				best = group;
				bestDelta = delta;
			}
		}
		if (!best) break;
		add(best);
	}
	const validation = new Set<string>();
	for (const group of ordered) {
		if (!selected.has(group)) continue;
		for (const row of group.rows) validation.add(row.id);
	}
	return validation;
}
