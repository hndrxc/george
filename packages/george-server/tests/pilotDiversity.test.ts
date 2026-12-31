import assert from 'node:assert/strict';
import test from 'node:test';
import { createDiversityIndex } from '../pilot/diversity.ts';
import type { Candidate, Task } from '../pilot/types.ts';

function letters(value: number): string {
	let out = '';
	let remaining = value;
	do {
		out = String.fromCharCode(97 + (remaining % 26)) + out;
		remaining = Math.floor(remaining / 26) - 1;
	} while (remaining >= 0);
	return out;
}

function row(task: Task, input: string, output: string): Candidate {
	return { task, input, output };
}

test('friendlier rewrites keep responsibility for doing the work', () => {
	const index = createDiversityIndex();
	const output = 'Would you please lend a hand with packing the boxes?';
	assert.equal(index.issue(row('friendlier', 'Pack the boxes.', output)), 'added_assistance');
	assert.equal(index.issue(row('friendlier', 'Help pack the boxes.', output)), null);
	assert.equal(index.issue(row('friendlier', 'Pack the boxes with us.', output)), null);
	assert.equal(
		index.issue(row('friendlier', 'Pack the boxes.', 'Could you box up the items, please?')),
		null,
	);
});

function distinctInput(seed: number): string {
	return `${letters(seed)}brave cedar dwells beyond quiet harbor`;
}

function distinctOutput(seed: number): string {
	return `${letters(seed)}delta ember floats over silver meadow`;
}

function fillerRow(task: Task, seed: number): Candidate {
	return row(task, distinctInput(seed), distinctOutput(seed + 5000));
}

function targetRow(task: Task, seed: number): Candidate {
	return row(task, 'Each of the hall lights flicker softly', distinctOutput(seed));
}

function targetIssue(task: Task, seed: number): Candidate {
	return row(task, 'Each of the corridor lamps glow', distinctOutput(seed));
}

test('blocks the fifth identical opening per task at the minimum and issue is read-only', () => {
	const index = createDiversityIndex();
	for (let seed = 0; seed < 4; seed++) index.add(targetRow('clean', seed));
	const distinct = row('clean', distinctInput(50), distinctOutput(51));
	const before = index.report();
	assert.equal(index.issue(targetIssue('clean', 50)), 'repeated_opening');
	assert.equal(index.issue(distinct), null);
	assert.deepEqual(index.report(), before);
});

test('uses current counted per-task totals for the two percent ceiling', () => {
	const index = createDiversityIndex();
	for (let seed = 0; seed < 245; seed++) index.add(fillerRow('clean', seed));
	for (let seed = 0; seed < 4; seed++) index.add(targetRow('clean', 1000 + seed));
	assert.equal(index.report().tasks.clean?.input.total, 249);
	assert.equal(index.report().tasks.clean?.input.allowed, 4);
	assert.equal(index.issue(targetIssue('clean', 2000)), 'repeated_opening');
	index.add(row('clean', 'Only lights', distinctOutput(3000)));
	assert.equal(index.report().tasks.clean?.input.total, 249);
	assert.equal(index.issue(targetIssue('clean', 2000)), 'repeated_opening');
	index.add(fillerRow('clean', 4000));
	assert.equal(index.report().tasks.clean?.input.allowed, 5);
	assert.equal(index.issue(targetIssue('clean', 2000)), null);
});

test('tracks tasks independently until the overall minimum binds', () => {
	const index = createDiversityIndex();
	for (let seed = 0; seed < 4; seed++) index.add(targetRow('clean', seed));
	assert.equal(index.issue(targetIssue('clean', 20)), 'repeated_opening');
	assert.equal(index.issue(targetIssue('grammar', 20)), null);
	for (let seed = 0; seed < 4; seed++) index.add(targetRow('grammar', 30 + seed));
	assert.equal(index.issue(targetIssue('grammar', 40)), 'repeated_opening');
	assert.equal(index.issue(targetIssue('clearer', 40)), 'repeated_opening');
	assert.equal(index.issue(row('clearer', distinctInput(40), distinctOutput(40))), null);
});

test('applies the overall half percent ceiling beyond the minimum', () => {
	const index = createDiversityIndex();
	for (let seed = 0; seed < 1990; seed++) index.add(fillerRow('clean', seed));
	for (let seed = 0; seed < 10; seed++) index.add(targetRow('clean', 5000 + seed));
	assert.equal(index.report().overall.input.allowed, 10);
	assert.equal(index.issue(targetIssue('clean', 9000)), 'repeated_opening');
	for (let seed = 0; seed < 200; seed++) index.add(fillerRow('clean', 10000 + seed));
	assert.equal(index.report().overall.input.allowed, 11);
	assert.equal(index.issue(targetIssue('clean', 9000)), null);
});

test('tracks input and output openings independently', () => {
	const index = createDiversityIndex();
	for (let seed = 0; seed < 4; seed++) index.add(targetRow('clean', seed));
	for (let seed = 0; seed < 4; seed++) {
		index.add(row('clean', distinctInput(100 + seed), 'Would you mind opening windows'));
	}
	assert.equal(index.issue(targetIssue('clean', 200)), 'repeated_opening');
	assert.equal(
		index.issue(row('clean', distinctInput(200), 'Would you mind closing doors')),
		'repeated_opening',
	);
	assert.equal(index.issue(row('clean', distinctInput(201), distinctOutput(201))), null);
});

test('counts a row once per side when both sides share the same text', () => {
	const index = createDiversityIndex();
	const shared = row('clean', 'Same opening words here now', 'Same opening words here now');
	index.add(shared);
	index.add(shared);
	assert.equal(index.report().overall.input.top[0]?.count, 2);
	assert.equal(index.report().overall.output.top[0]?.count, 2);
});

test('merges case, punctuation, hyphen, apostrophe and number variants', () => {
	const index = createDiversityIndex();
	[
		'Each of the, hall lights flicker.',
		'EACH OF THE! corridor lamps glow.',
		'each-of-the kitchen candles burn.',
		'  Each   of\tthe   porch bulbs shine  ',
	].forEach((input, seed) => {
		index.add(row('clean', input, distinctOutput(seed)));
	});
	assert.equal(
		index.issue(row('clean', 'each of the main doors close', distinctOutput(20))),
		'repeated_opening',
	);

	const apostrophes = createDiversityIndex();
	[
		"Team's morning briefing notes are ready.",
		'TEAMS MORNING BRIEFING is posted.',
		'team’s morning briefing starts soon.',
		'Teams, morning; briefing! rises early.',
	].forEach((input, seed) => {
		apostrophes.add(row('clean', input, distinctOutput(seed)));
	});
	assert.equal(
		apostrophes.issue(row('clean', 'teams morning briefing ends today', distinctOutput(20))),
		'repeated_opening',
	);

	const numbers = createDiversityIndex();
	[
		'2 people arrived before noon today.',
		'12 people arrived before noon today.',
		'two people arrived before noon today.',
		'1,000 people arrived before noon today.',
	].forEach((input, seed) => {
		numbers.add(row('clean', input, distinctOutput(seed)));
	});
	assert.equal(
		numbers.issue(row('clean', '3 people arrived before noon today.', distinctOutput(20))),
		'repeated_opening',
	);
	assert.equal(numbers.report().overall.input.top[0]?.opening, '# people arrived');
});

test('skips sides with fewer than three words and counts exactly three', () => {
	const index = createDiversityIndex();
	for (let seed = 0; seed < 5; seed++) index.add(row('clean', 'Only two', distinctOutput(seed)));
	assert.equal(index.issue(row('clean', 'Only two', distinctOutput(21))), null);
	assert.equal(index.report().overall.input.total, 0);
	for (let seed = 0; seed < 4; seed++)
		index.add(row('grammar', 'Alpha bravo charlie', distinctOutput(100 + seed)));
	assert.equal(
		index.issue(row('grammar', 'Alpha bravo charlie', distinctOutput(200))),
		'repeated_opening',
	);
});

test('removal frees capacity and a task without the opening cannot consume another task’s overall count', () => {
	const index = createDiversityIndex();
	const rows = Array.from({ length: 4 }, (_, seed) => targetRow('clean', seed));
	for (const item of rows) index.add(item);
	index.add(fillerRow('grammar', 90));
	index.remove(targetRow('grammar', 91));
	assert.equal(index.report().overall.input.top[0]?.count, 4);
	assert.equal(index.issue(targetIssue('clean', 80)), 'repeated_opening');
	index.remove(rows[0]);
	assert.equal(index.issue(targetIssue('clean', 80)), null);
	assert.equal(index.report().overall.input.total, 4);
	assert.equal(index.report().overall.output.total, 4);
	const afterRemove = index.report();
	index.remove(row('clean', distinctInput(999), distinctOutput(999)));
	assert.deepEqual(index.report(), afterRemove);
});

test('seeding over-limit history blocks only that opening and removal can restore capacity', () => {
	const index = createDiversityIndex();
	const rows = Array.from({ length: 10 }, (_, seed) => targetRow('clean', seed));
	for (const item of rows) index.add(item);
	assert.equal(index.issue(targetIssue('clean', 80)), 'repeated_opening');
	assert.equal(index.issue(row('clean', distinctInput(80), distinctOutput(81))), null);
	assert.equal(index.report().overall.input.top[0]?.excess, 2);
	assert.equal(index.report().tasks.clean?.input.top[0]?.excess, 6);
	for (const item of rows.slice(0, 6)) index.remove(item);
	assert.equal(index.issue(targetIssue('clean', 82)), 'repeated_opening');
	index.remove(rows[6]);
	assert.equal(index.issue(targetIssue('clean', 83)), null);
});

test('reports overall and per-task totals, limits and top openings', () => {
	const index = createDiversityIndex();
	for (let seed = 0; seed < 3; seed++) index.add(targetRow('clean', seed));
	index.add(targetRow('grammar', 90));
	for (let seed = 10; seed < 12; seed++) index.add(fillerRow('clean', seed));
	const report = index.report();
	assert.equal(report.overall.input.total, 6);
	assert.deepEqual(report.overall.input.top[0], {
		opening: 'each of the',
		count: 4,
		allowed: 8,
		excess: 0,
	});
	assert.equal(report.tasks.clean?.input.total, 5);
	assert.equal(report.tasks.clean?.input.top[0]?.count, 3);
	assert.equal(report.tasks.grammar?.input.top[0]?.count, 1);
});

test('rejects friendlier rows whose only change is a courtesy wrapper', () => {
	const index = createDiversityIndex();
	const before = index.report();
	const pairs: [string, string][] = [
		['Send the report to Ana.', 'Please send the report to Ana.'],
		['Review the draft.', 'Would you please review the draft?'],
		['Close the door.', 'Could you kindly close the door?'],
		['Kindly confirm receipt.', 'Confirm receipt.'],
		['Before the meeting, send the agenda.', 'Before the meeting, please send the agenda.'],
		['When you have time, review the notes.', 'When you have time, could you review the notes?'],
		['Please lock the door!', 'Lock the door?'],
		['SEND THE FILE NOW.', 'Would you send the file now?'],
		['Please kindly water the plants.', 'Water the plants.'],
	];
	for (const [input, output] of pairs) {
		assert.equal(index.issue(row('friendlier', input, output)), 'courtesy_template');
	}
	assert.deepEqual(index.report(), before);
});

test('allows friendlier action rephrases and courtesy-only pairs for other tasks', () => {
	const index = createDiversityIndex();
	assert.equal(
		index.issue(
			row('friendlier', 'Send the report now.', 'Please send the report when you have a moment.'),
		),
		null,
	);
	assert.equal(
		index.issue(
			row('friendlier', 'Review the document.', 'Could you take a look at the document?'),
		),
		null,
	);
	assert.equal(
		index.issue(row('friendlier', 'Open the window.', 'Would you mind opening the window?')),
		null,
	);
	for (const task of ['formal', 'clearer', 'clean'] as Task[]) {
		assert.equal(index.issue(row(task, 'Send the report.', 'Please send the report.')), null);
		assert.equal(
			index.issue(
				row(
					task,
					'Before the meeting, send the agenda.',
					'Before the meeting, could you please send the agenda?',
				),
			),
			null,
		);
	}
});

test('rejects shorter and clearer rows with nominalization padding in the input', () => {
	const index = createDiversityIndex();
	const before = index.report();
	const inputs = [
		'I will carry out the rinsing of my swimming cap after practice.',
		'She performed the rinsing of her swimming cap after practice.',
		'The act of rinsing my cap took a minute.',
		'He undertook the rinsing of the cap carefully.',
		'They did a rinsing of the cap before storing it.',
		'She carries out the cleaning of the room each morning.',
		'The reason for the delay is because the road was closed.',
		'He explained the trick, and that is how the lock opens.',
	];
	for (const task of ['shorter', 'clearer'] as Task[]) {
		for (const input of inputs) {
			assert.equal(
				index.issue(row(task, input, 'I will rinse my swimming cap after practice.')),
				'padding_template',
			);
		}
	}
	assert.deepEqual(index.report(), before);
});

test('padding gate precedes opening limits and applies only to shorter and clearer', () => {
	const index = createDiversityIndex();
	const paddingInput = 'I will carry out the rinsing of my swimming cap after practice.';
	for (let seed = 0; seed < 4; seed++)
		index.add(row('shorter', paddingInput, distinctOutput(seed)));
	assert.equal(
		index.issue(row('shorter', paddingInput, 'I will rinse my swimming cap after practice.')),
		'padding_template',
	);
	assert.equal(
		index.issue(
			row('shorter', 'I will rinse my swimming cap after practice.', 'Rinse my swimming cap.'),
		),
		null,
	);
	assert.equal(
		index.issue(
			row('clearer', 'I will rinse my swimming cap after practice.', 'Rinse my swimming cap.'),
		),
		null,
	);
	for (const task of ['clean', 'friendlier', 'formal'] as Task[]) {
		assert.equal(
			index.issue(row(task, paddingInput, 'I will rinse my swimming cap after practice.')),
			null,
		);
	}
});
