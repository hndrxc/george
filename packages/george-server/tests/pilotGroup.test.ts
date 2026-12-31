import assert from 'node:assert/strict';
import test from 'node:test';
import { groupPairs } from '../pilot/group.ts';
import type { Row, Task } from '../pilot/types.ts';

const id = (value: number): string => value.toString(16).padStart(20, '0');
const row = (value: number, input: string, output?: string, task: Task = 'clean'): Row => ({
	id: id(value),
	task,
	input,
	output: output ?? input,
});

test('links identical plain and masked sides across input and output', () => {
	const groups = groupPairs([
		row(
			1,
			'The harbour ferry leaves before dawn tomorrow.',
			'Please deliver 3 signed copies to Priya before Friday.',
		),
		row(2, 'ＴＨＥ harbour ferry leaves before dawn tomorrow!', undefined, 'grammar'),
		row(3, 'Please deliver seven signed copies to Omar before Monday.'),
		row(4, 'Ready.'),
		row(5, 'A quiet depot stores timber beside the north gate.', 'ready!'),
	]);
	assert.equal(groups.get(id(2)), id(1));
	assert.equal(groups.get(id(3)), id(1));
	assert.equal(groups.get(id(5)), id(4));
});

test('links transitively across tasks through a shared variant side', () => {
	const groups = groupPairs([
		row(11, 'Please send the signed quarterly report to Priya on Friday.'),
		row(
			12,
			'A silver comet glows beside the winter harbour.',
			'Please send the signed monthly report to Omar on Monday.',
			'formal',
		),
		row(
			13,
			'Please send the signed monthly summary to Omar on Monday.',
			'The copper kettle whistles near the wooden counter.',
			'grammar',
		),
	]);
	assert.equal(groups.get(id(11)), id(11));
	assert.equal(groups.get(id(12)), id(11));
	assert.equal(groups.get(id(13)), id(11));
});

test('links short template variants but not short texts sharing one content word', () => {
	const groups = groupPairs([
		row(21, 'Send the contract today.'),
		row(22, 'Send the agreement today.'),
		row(23, 'Send the invoice tomorrow.'),
	]);
	assert.equal(groups.get(id(22)), id(21));
	assert.equal(groups.get(id(23)), id(23));
});

test('shared nouns and verbs in unrelated short clauses do not bridge topics', () => {
	const groups = groupPairs([
		row(24, 'The side door is open.'),
		row(25, 'Open the fridge door.'),
		row(26, 'The fridge is running.'),
	]);
	assert.notEqual(groups.get(id(24)), groups.get(id(25)));
	assert.notEqual(groups.get(id(25)), groups.get(id(26)));
});

test('links meaningful template edits at the content threshold', () => {
	const groups = groupPairs([
		row(31, 'Please attach the signed harbour lighting report for Priya before Friday.'),
		row(
			32,
			'A silver comet glows beside the winter harbour.',
			'Please attach the signed depot kitchen report for Omar before Monday.',
		),
	]);
	assert.equal(groups.get(id(32)), id(31));
});

test('does not join rows that only share openers or function words', () => {
	const groups = groupPairs([
		row(33, 'Dear Priya, thank you for the update on the harbour lighting.'),
		row(34, 'Dear Omar, thank you for the update on the kitchen rota.'),
		row(35, 'Please let me know if you need anything else.'),
		row(36, 'Please let me know when the meeting starts tomorrow.'),
		row(37, 'It is in the wooden box beside the door.'),
		row(38, 'It is on the copper shelf above the counter.'),
	]);
	for (const value of [33, 34, 35, 36, 37, 38]) assert.equal(groups.get(id(value)), id(value));
});

test('links a short side contained in a long side with a shared content phrase', () => {
	const groups = groupPairs([
		row(41, 'Send the signed harbour report today.'),
		row(
			42,
			'A silver comet glows beside the winter harbour.',
			'Send the signed harbour report today after the committee reviews the budget timetable invoices staffing equipment storage permits safety inspection photographs archive.',
		),
		row(43, 'Fetch the brass lantern tonight.'),
		row(
			44,
			'The copper kettle whistles near the wooden counter.',
			'Fetch the wooden brass kettle lantern copper tonight ferry depot permits safety inspection photographs archive timetable.',
		),
	]);
	assert.equal(groups.get(id(42)), id(41));
	assert.equal(groups.get(id(43)), id(43));
	assert.equal(groups.get(id(44)), id(44));
});

test('links scattered shared content below the duplicate threshold', () => {
	const groups = groupPairs([
		row(
			51,
			'The committee reviewed the harbour budget timetable ferry depot permits safety inspection photographs.',
		),
		row(
			52,
			'A silver comet glows beside the winter harbour.',
			'Photographs safety permits depot ferry schedule budget harbour audited minutes drawings binder.',
		),
	]);
	assert.equal(groups.get(id(52)), id(51));
});

test('is stable under row reordering and includes singletons and empty sides', () => {
	const rows = [
		row(61, 'Please send the signed quarterly report to Priya on Friday.'),
		row(
			62,
			'A silver comet glows beside the winter harbour.',
			'Please send the signed monthly report to Omar on Monday.',
		),
		row(63, 'Fetch the brass lantern tonight.'),
		row(64, '', ''),
		row(65, '   ', '!!!'),
	];
	const groups = groupPairs(rows);
	const reversed = groupPairs([...rows].reverse());
	const rotated = groupPairs([rows[3], rows[0], rows[4], rows[2], rows[1]]);
	assert.equal(groups.size, rows.length);
	for (const entry of rows) {
		assert.equal(reversed.get(entry.id), groups.get(entry.id));
		assert.equal(rotated.get(entry.id), groups.get(entry.id));
	}
	assert.equal(groups.get(id(62)), id(61));
	assert.equal(groups.get(id(63)), id(63));
	assert.equal(groups.get(id(64)), id(64));
	assert.equal(groups.get(id(65)), id(65));
	assert.equal(groupPairs([]).size, 0);
});
