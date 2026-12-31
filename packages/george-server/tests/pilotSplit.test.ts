import assert from 'node:assert/strict';
import test from 'node:test';
import { validationIds } from '../pilot/split.ts';
import { mix, type Row, type Task } from '../pilot/types.ts';

type Fixture = {
	rows: Row[];
	groups: Row[][];
	map: Map<string, string>;
};

function fixture(specs: readonly (readonly Task[])[]): Fixture {
	const rows: Row[] = [];
	const groups: Row[][] = [];
	const map = new Map<string, string>();
	let next = 0;
	for (const [index, tasks] of specs.entries()) {
		const groupId = `group-${index}`;
		const members: Row[] = [];
		for (const task of tasks) {
			const row: Row = {
				id: (next++).toString(16).padStart(20, '0'),
				task,
				input: 'Input.',
				output: 'Output.',
			};
			members.push(row);
			rows.push(row);
			map.set(row.id, groupId);
		}
		groups.push(members);
	}
	return { rows, groups, map };
}

function repeated(task: Task, count: number, size = 1): Task[][] {
	return Array.from({ length: count }, () => Array.from({ length: size }, () => task));
}

function mixed(count: number, first: Task, second: Task): Task[][] {
	return Array.from({ length: count }, () => [first, second]);
}

function taskCounts(rows: readonly Row[], ids: ReadonlySet<string>): Map<Task, number> {
	const counts = new Map<Task, number>();
	for (const row of rows) {
		if (ids.has(row.id)) counts.set(row.task, (counts.get(row.task) ?? 0) + 1);
	}
	return counts;
}

function selectedGroupCount(groups: readonly Row[][], ids: ReadonlySet<string>): number {
	let selected = 0;
	for (const group of groups) {
		let inValidation = 0;
		for (const row of group) if (ids.has(row.id)) inValidation++;
		assert.ok(inValidation === 0 || inValidation === group.length);
		if (inValidation === group.length) selected++;
	}
	return selected;
}

function rowsIn(groups: readonly Row[][], ids: ReadonlySet<string>): number {
	let count = 0;
	for (const group of groups) for (const row of group) if (ids.has(row.id)) count++;
	return count;
}

function sorted(ids: ReadonlySet<string>): string[] {
	return [...ids].sort();
}

test('assigns the exact largest-remainder quotas for 45,000 singleton rows', () => {
	let next = 0;
	const rows: Row[] = [];
	for (const task of Object.keys(mix) as Task[]) {
		for (let i = 0; i < mix[task]; i++) {
			rows.push({
				id: (next++).toString(16).padStart(20, '0'),
				task,
				input: 'Input.',
				output: 'Output.',
			});
		}
	}
	const validation = validationIds(rows, new Map());
	assert.equal(validation.size, 2250);
	const counts = taskCounts(rows, validation);
	assert.equal(counts.get('clean'), 900);
	assert.equal(counts.get('grammar'), 450);
	assert.equal(counts.get('wrongWord'), 250);
	assert.equal(counts.get('protected'), 200);
	const tones = (['formal', 'friendlier', 'shorter', 'clearer'] as Task[]).map((task) =>
		counts.get(task),
	);
	assert.deepEqual(tones.sort(), [112, 112, 113, 113]);
});

test('treats rows missing from the group map as singletons and rounds 5% half up', () => {
	const { rows } = fixture(repeated('clean', 30));
	assert.equal(validationIds(rows, new Map()).size, 2);
	assert.equal(validationIds([], new Map()).size, 0);
});

test('is independent of row and group-map order while keeping groups intact on both sides', () => {
	const pairs = [...mixed(50, 'clean', 'grammar'), ...repeated('clean', 50, 2)];
	const singles = [...repeated('clean', 100), ...repeated('grammar', 100)];
	const data = fixture([...pairs, ...singles]);
	const validation = validationIds(data.rows, data.map);
	const counts = taskCounts(data.rows, validation);
	assert.equal(counts.get('clean'), 13);
	assert.equal(counts.get('grammar'), 7);
	const selectedPairs = selectedGroupCount(
		pairs.map((_, i) => data.groups[i] ?? []),
		validation,
	);
	assert.ok(selectedPairs > 0);
	assert.ok(selectedPairs < pairs.length);
	assert.ok(rowsIn(data.groups.slice(pairs.length), validation) > 0);
	const shuffled = [
		...data.rows.filter((_, i) => i % 2 === 0),
		...data.rows.filter((_, i) => i % 2 === 1),
	];
	const reversedMap = new Map([...data.map].reverse());
	assert.deepEqual(sorted(validationIds(shuffled, reversedMap)), sorted(validation));
	assert.deepEqual(sorted(validationIds(data.rows, data.map)), sorted(validation));
});

test('counts a mixed-task group toward every task quota without splitting it', () => {
	const data = fixture(mixed(100, 'clean', 'grammar'));
	const validation = validationIds(data.rows, data.map);
	const counts = taskCounts(data.rows, validation);
	assert.equal(counts.get('clean'), 5);
	assert.equal(counts.get('grammar'), 5);
	assert.equal(selectedGroupCount(data.groups, validation), 5);
});

test('fills exact quotas with singletons after taking about 5% of paired rows', () => {
	const pairSpecs = repeated('clean', 50, 2);
	const singleSpecs = repeated('clean', 100);
	const data = fixture([...pairSpecs, ...singleSpecs]);
	const validation = validationIds(data.rows, data.map);
	assert.equal(validation.size, 10);
	assert.equal(rowsIn(data.groups.slice(0, pairSpecs.length), validation), 4);
	assert.equal(rowsIn(data.groups.slice(pairSpecs.length), validation), 6);
	assert.equal(selectedGroupCount(data.groups.slice(0, pairSpecs.length), validation), 2);
});

test('selects whole large groups at about 5% when there are no singletons', () => {
	const data = fixture(repeated('clean', 100, 10));
	const validation = validationIds(data.rows, data.map);
	assert.equal(validation.size, 50);
	assert.equal(selectedGroupCount(data.groups, validation), 5);
});

test('approximates the quota with whole groups when no singleton can fill the gap', () => {
	const data = fixture(repeated('clean', 33, 3));
	const validation = validationIds(data.rows, data.map);
	assert.equal(validation.size, 6);
	assert.equal(selectedGroupCount(data.groups, validation), 2);
});

test('never splits a group far larger than its task quota', () => {
	const huge = Array.from({ length: 20 }, () => 'clean' as Task);
	const withSingletons = fixture([huge, ...repeated('clean', 80)]);
	const validation = validationIds(withSingletons.rows, withSingletons.map);
	assert.equal(validation.size, 5);
	assert.equal(selectedGroupCount([withSingletons.groups[0] ?? []], validation), 0);
	const onlyHuge = fixture([huge, huge]);
	assert.equal(validationIds(onlyHuge.rows, onlyHuge.map).size, 0);
	assert.equal(selectedGroupCount(onlyHuge.groups, new Set()), 0);
});
