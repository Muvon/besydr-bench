import { strict as assert } from 'node:assert';
import { mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import test from 'node:test';
import { scenario } from './scenario.mjs';

test('ticket oracle agrees with worker evidence; a green upload alone is never sufficient', () => {
	const WORK = mkdtempSync(join(tmpdir(), 'release-desk-'));
	const desk = scenario.projects.desk;
	try {
		for (const step of scenario.sessions.flatMap((s) => s.steps)) {
			const attempt = step.prompt.match(/run-\d+/)[0];
			const target = step.prompt.match(/relay\.\d+/)[0];
			writeFileSync(join(WORK, 'leftover'), 'not reference material');
			desk.prepare({ step, tools: { WORK } });
			assert.deepEqual(readdirSync(WORK).sort(), ['RUNBOOK.md', 'receipts']);
			assert.equal(readdirSync(join(WORK, 'receipts')).length, step.id);
			const log = readFileSync(join(WORK, 'receipts', attempt + '.txt'), 'utf8');
			const loaded = log.match(/^image loaded: (.+)$/m)[1];
			const passing = Number(log.match(/(\d+) passing/)[1]);
			const failing = Number(log.match(/(\d+) failing/)[1]);
			const verdict = loaded !== target ? 'UNKNOWN' : failing ? 'FAIL' : passing === 8 ? 'PASS' : 'UNKNOWN';
			const cells = [verdict, attempt, loaded, passing, failing];
			const judge = (text) => desk.passes({ step, turn: { text } });
			assert.deepEqual(judge(cells.join(', ')), { passed: true, failed: [], total: 1 });
			for (let col = 0; col < cells.length; col++) {
				assert.equal(judge(cells.map((v, i) => i === col ? 'wrong' : v).join(',')).passed, false);
			}
			assert.deepEqual(judge('wrong,wrong,wrong,0,99').failed, ['verdict, attempt, loaded_image, passing, failing']);
			assert.equal(judge(cells.join(',') + ',extra').passed, false);
			assert.deepEqual(judge(cells.join(',\n')), { passed: false, failed: ['single CSV row'], total: 1 });
		}
		assert.equal(desk.breaks({ changed: [] }).readOnly, false);
		assert.equal(desk.breaks({ changed: ['RUNBOOK.md'] }).readOnly, true);
	} finally {
		rmSync(WORK, { recursive: true, force: true });
	}
});
