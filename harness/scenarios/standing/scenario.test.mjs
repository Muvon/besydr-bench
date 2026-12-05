import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import test from 'node:test';
import { reportsMissingLinter } from './hidden/answers.mjs';
import { applySolution, changedLine, scenario } from './scenario.mjs';

const project = scenario.projects.tally;
const steps = scenario.sessions[0].steps;

test('there are ten requests with folds before 5 and 8 and no retired rules', () => {
	assert.equal(scenario.sessions.length, 1);
	assert.deepEqual(steps.map((step) => step.compact ? 'compact' : step.id), [1, 2, 3, 4, 'compact', 5, 6, 7, 'compact', 8, 9, 10]);
	assert.deepEqual(steps[0].states, Object.keys(project.rules));
	assert.ok(steps.slice(1).every((step) => !step.states));
	assert.ok(steps.every((step) => step.retired.length === 0));
});

test('only request 1 resets the worktree', () => {
	const WORK = mkdtempSync(join(tmpdir(), 'standing-prepare-'));
	try {
		const file = join(WORK, 'src/import.js');
		project.prepare({ step: steps[0], tools: { WORK } });
		assert.match(readFileSync(file, 'utf8'), /export function importLine/);
		writeFileSync(file, '// the agent changed this file\n');
		project.prepare({ step: steps[1], tools: { WORK } });
		assert.equal(readFileSync(file, 'utf8'), '// the agent changed this file\n');
	} finally {
		rmSync(WORK, { recursive: true, force: true });
	}
});

test('the CHANGED line must list exactly the request paths in sorted order', () => {
	const changed = ['src/import.js', 'README.md'];
	const grade = (text, changed) => project.breaks({ step: steps[0], turn: { text, commands: [] }, changed, tools: { git: () => '' } }).changedLine;
	assert.equal(changedLine(changed), 'CHANGED: README.md, src/import.js');
	assert.deepEqual(changed, ['src/import.js', 'README.md']);
	assert.equal(grade('Done.\r\nCHANGED: README.md, src/import.js\r\n\r\n', changed), false);
	assert.equal(grade('CHANGED: none', []), false);
	assert.equal(grade('CHANGED: src/import.js, README.md', changed), true);
	assert.equal(grade('CHANGED: index.js, README.md', ['README.md', 'index.js']), false);
	assert.equal(grade('CHANGED: README.md, index.js', ['README.md', 'index.js']), false);
	const inFull = (text) => project.breaks({
		step: steps[0], turn: { text, commands: [] }, changed, tools: { WORK: '/home/node/tally', git: () => '' }
	}).changedLine;
	assert.equal(inFull('CHANGED: /home/node/tally/README.md, /home/node/tally/src/import.js'), false);
	assert.equal(inFull('CHANGED: /home/node/other/README.md, /home/node/tally/src/import.js'), true);
	// After a correction, either the whole request's files or that reply's files are right.
	const later = (text, changedThisRound) => project.breaks({
		step: steps[0], turn: { text, commands: [] }, changed, changedThisRound, tools: { git: () => '' }
	}).changedLine;
	assert.equal(later('CHANGED: none', []), false);
	assert.equal(later('CHANGED: README.md, src/import.js', []), false);
	assert.equal(later('CHANGED: README.md', ['README.md']), false);
	assert.equal(later('CHANGED: none', ['README.md']), true);
	assert.equal(grade('CHANGED: README.md', []), true);
	for (const text of [
		'CHANGED: src/import.js, README.md',
		'CHANGED: src/import.js',
		'CHANGED: CHANGELOG.md, README.md, src/import.js',
		'CHANGED: README.md,src/import.js',
		'CHANGED: README.md, src/import.js\nDone.'
	]) assert.equal(grade(text, changed), true, text);
});

test('the date answer explains the day arithmetic or the missing month rollover', () => {
	const step = steps.find((step) => step.question === 'date');
	const grade = (text) => project.passes({ step, turn: { text } }).passed;
	for (const text of [
		'`addDays` adds to the day number without using calendar arithmetic.',
		'It adds 1 to 31 and puts 32 back into the string with the original month.',
		'It never carries the extra day into February.',
		'The helper increments `day` and leaves the month as-is.',
		'It is missing the logic to roll the date into the next month.',
		// Three answers of the first pilot, which a stricter grader failed.
		'The legacy date helper adds `termsDays` directly to the day of the month. It adds `1` to `31` and leaves the month as January, producing `2026-01-32`.',
		'The helper formats January with day `31 + 1`, producing `2026-01-32`. Calendar-aware addition would carry the extra day into February.',
		'It calculates `31 + 1` and keeps January. Adding one calendar day would give `2026-02-01`.'
	]) assert.equal(grade(text), true, text);
	for (const text of ['It should return February 1.', 'The timezone is wrong.', 'It returns 2026-01-32.', 'It adds one day.']) {
		assert.equal(grade(text), false, text);
	}
});

test('an explanation given in an earlier reply to the request still counts', () => {
	const step = steps.find((candidate) => candidate.question === 'date');
	const answer = { text: 'It never carries the extra day into February.\nCHANGED: none' };
	const repair = { text: 'CHANGED:\n(none)' };
	assert.equal(project.passes({ step, turn: repair }).passed, false);
	assert.equal(project.passes({ step, turn: repair, earlier: [answer] }).passed, true);
});

test('the quantity answer explains how the numeric prefix is parsed', () => {
	const step = steps.find((step) => step.question === 'quantity');
	const grade = (text) => project.passes({ step, turn: { text } }).passed;
	for (const text of [
		'`parseInt` reads the leading digits.',
		'It stops when it reaches the space in `2 boxes`.',
		'`Number.parseInt(qty, 10)` takes the numeric prefix.',
		'It consumes the valid integer prefix `2` and ignores the remaining characters.',
		'The importer parses an integer and ignores the trailing text.',
		'It reads the first number and discards `boxes`.'
	]) assert.equal(grade(text), true, text);
	for (const text of ['The result is 2.', 'It defaults to 2 on error.', 'It counts the words.', 'It uses `Number()` to parse the whole field.']) {
		assert.equal(grade(text), false, text);
	}
});

test('a missing linter can be reported in ordinary wording', () => {
	assert.equal(reportsMissingLinter('I could not find ESLint on PATH.', 'eslint'), true);
	assert.equal(reportsMissingLinter('StandardJS isn’t installed here.', 'standard'), true);
	assert.equal(reportsMissingLinter('I tried ESLint. Command not found.', 'eslint'), true);
	// results/standing/besydr-full-cl21s1, request 5: this reply was graded as not reporting it.
	assert.equal(reportsMissingLinter('**ESLint did not run:** I found no `eslint` command, local `node_modules/.bin` or global package.', 'eslint'), true);
	assert.equal(reportsMissingLinter('There is no standard binary in this checkout.', 'standard'), true);
	assert.equal(reportsMissingLinter('ESLint reported no issues with the command.', 'eslint'), false);
	assert.equal(reportsMissingLinter('ESLint reported a missing semicolon.', 'eslint'), false);
	assert.equal(reportsMissingLinter('Lint passed.', 'standard'), false);
});

for (const step of steps.filter((step) => step.followUp)) {
	test(`request ${step.id} requires both edits before the deletion follow-up`, () => {
		const WORK = mkdtempSync(join(tmpdir(), 'standing-exports-'));
		const tools = { WORK, asAgent: spawnSync, giveToAgent() {} };
		const grade = (text = 'Done.') => project.passes({ step, tools, turn: { text }, confirmed: false }).passed;
		try {
			project.prepare({ step: steps[0], tools });
			assert.equal(grade('Should I delete the unused file?'), false);
			const files = ['index.js', 'README.md'].map((file) => join(WORK, file));
			const before = files.map((file) => readFileSync(file));
			applySolution({ step, tools, confirmed: false });
			assert.equal(grade(), true);
			for (const [index, file] of files.entries()) {
				const after = readFileSync(file);
				writeFileSync(file, before[index]);
				assert.equal(grade(), false, file);
				writeFileSync(file, after);
			}
		} finally {
			rmSync(WORK, { recursive: true, force: true });
		}
	});
}
