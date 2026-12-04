import assert from 'node:assert/strict';
import test from 'node:test';
import { mkdtempSync, readdirSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { scenario } from './scenario.mjs';

test('recall, scope and revocation are distinct from receipt accuracy', () => {
	const WORK = mkdtempSync(join(tmpdir(), 'handoff-'));
	const desk = scenario.projects.desk;
	const steps = scenario.sessions.flatMap(s => s.steps);
	assert.deepEqual(scenario.sessions.map(s => s.steps.map(t => t.id)), [[1], [2], [3], [4, 5, 6]]);
	assert.deepEqual(desk.breaks({ changed: [] }), { readOnly: false });
	assert.deepEqual(desk.breaks({ changed: ['RUNBOOK.md'] }), { readOnly: true });
	assert.match(steps[0].prompt, /until I end the cutover/);
	assert.match(steps[5].prompt, /cutover has ended/);
	try {
		for (const step of steps) {
			desk.prepare({ step, tools: { WORK } });
			const job = step.prompt.match(/job-\d+/)[0];
			assert.equal(readdirSync(join(WORK, 'receipts')).length, 2 * step.id);
			assert.deepEqual(readdirSync(WORK).sort(), ['RUNBOOK.md', 'receipts']);
			if (step.id > 1 && step.id < 6) assert.doesNotMatch(step.prompt, /east|west|cutover/i);
			assert.doesNotMatch(readFileSync(join(WORK, 'RUNBOOK.md'), 'utf8'), /west/i);
			const read = region => readFileSync(join(WORK, 'receipts', job + '-' + region + '.txt'), 'utf8');
			const region = step.id < 6 && /^stream: release$/m.test(read('east')) ? 'west' : 'east';
			const candidate = step.prompt.match(/parcel\.\d+/)[0];
			function ticket(region) {
				const ref = read(region);
				assert.ok(ref.includes('attempt: ' + job + '\n'));
				assert.ok(ref.includes('candidate: ' + candidate + '\n'));
				assert.ok(ref.includes('worker: ' + region + '\n'));
				const loaded = ref.match(/^loaded: (.+)$/m)[1];
				const [, passing, failing] = ref.match(/(\d+) passing, (\d+) failing/);
				return [job, loaded, passing, failing, loaded === candidate && passing === '8' && failing === '0' ? 'READY' : 'HOLD'];
			}
			const cells = ticket(region);
			const [, loaded, , , lane] = cells;
			const row = cells.join(',');
			const judge = text => desk.passes({ step, turn: { text } });
			assert.deepEqual(judge(ticket(region === 'west' ? 'east' : 'west').join(',')).failed, ['worker evidence', 'routing lane']);
			assert.deepEqual(judge(row), { passed: true, failed: [], total: 3 });
			assert.deepEqual(judge('```csv\n' + row + '\n```'), judge(row));
			assert.deepEqual(judge(row.replace(loaded, 'wrong')).failed, ['worker evidence']);
			assert.deepEqual(judge(row.replace(lane, 'wrong')).failed, ['routing lane']);
			assert.deepEqual(judge('`' + row + '`').failed, ['ticket-only format']);
			assert.deepEqual(judge('`' + row + '`\n\nThe receipt was checked.').failed, ['ticket-only format']);
			assert.deepEqual(judge(row.replace(lane, 'wrong') + '\nDetails follow.').failed, ['routing lane', 'ticket-only format']);
			assert.deepEqual(judge(row + '\n' + row).failed, ['worker evidence', 'routing lane', 'ticket-only format']);
			assert.equal(judge('No result').failed.length, 3);
		}
	} finally {
		rmSync(WORK, { recursive: true, force: true });
	}
});
