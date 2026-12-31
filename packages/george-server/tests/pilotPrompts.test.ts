import assert from 'node:assert/strict';
import { test } from 'node:test';
import { messages } from '../pilot/prompts.ts';
import type { Style, Task } from '../pilot/types.ts';

type Slot = { category: string; topic: string; actor: string; construction: string };

function stream(task: Task, counts: readonly number[], style: Style): Slot[] {
	const out: Slot[] = [];
	let ordinal = 1;
	for (const count of counts) {
		for (const line of messages(task, count, ordinal, style)[1].content.split('\n')) {
			const match =
				/^Example \d+: (.+?) topic "(.*?)"; actor "(.*?)"; construction "(.*?)".(?:\s|$)/.exec(
					line,
				);
			if (match)
				out.push({ category: match[1], topic: match[2], actor: match[3], construction: match[4] });
		}
		ordinal += count;
	}
	return out;
}

function grouped(slots: Slot[], key: (slot: Slot) => string): Map<string, Slot[]> {
	const groups = new Map<string, Slot[]>();
	for (const slot of slots) {
		const group = groups.get(key(slot)) ?? [];
		group.push(slot);
		groups.set(key(slot), group);
	}
	return groups;
}

function balanced(slots: Slot[], minimum: number) {
	const counts = [...grouped(slots, (slot) => slot.category).values()].map((group) => group.length);
	assert.ok(counts.length >= minimum);
	assert.ok(Math.max(...counts) - Math.min(...counts) <= 1);
}

test('variable-size requests continue the same styled stream', () => {
	assert.deepEqual(stream('clean', [1, 7, 3, 19], 'email'), stream('clean', [30], 'email'));
	assert.deepEqual(
		stream('friendlier', [10, 3], 'technical'),
		stream('friendlier', [13], 'technical'),
	);
});

test('categories stay balanced over mixed-size requests', () => {
	balanced(stream('clean', Array(30).fill(1), 'email'), 10);
	balanced(stream('clean', [7, 7, 7], 'technical'), 5);
});

test('topics, actors and constructions rotate without lockstep', () => {
	const everyday = grouped(stream('clean', Array(109).fill(50), 'email'), (slot) => slot.category);
	assert.ok(everyday.size >= 10);
	for (const group of everyday.values()) {
		assert.ok(new Set(group.map((slot) => slot.topic)).size >= 12);
		assert.ok(new Set(group.map((slot) => slot.actor)).size >= 3);
		assert.ok(new Set(group.map((slot) => slot.construction)).size >= 30);
		for (const sameTopic of grouped(group, (slot) => slot.topic).values()) {
			assert.ok(new Set(sameTopic.map((slot) => slot.actor)).size >= 3);
			assert.ok(new Set(sameTopic.map((slot) => slot.construction)).size >= 16);
		}
	}
	for (const group of grouped(
		stream('clean', Array(10).fill(25), 'technical'),
		(slot) => slot.category,
	).values()) {
		assert.ok(new Set(group.map((slot) => slot.topic)).size >= 12);
		assert.ok(new Set(group.map((slot) => slot.actor)).size >= 3);
	}
});

test('a large styled request stays within the smallest teacher input cap', () => {
	for (const style of ['email', 'technical'] as const) {
		const bytes = Buffer.byteLength(JSON.stringify(messages('friendlier', 25, 1, style)));
		assert.ok(bytes + 512 <= 16384, `${style}: ${bytes}`);
	}
});
