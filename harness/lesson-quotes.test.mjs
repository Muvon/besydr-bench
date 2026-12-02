import assert from 'node:assert/strict';
import { mkdtempSync, mkdirSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import test from 'node:test';
import { scoreLessonQuotes } from './lesson-quotes.mjs';

test('only words in one scripted turn of the cited session count as a match', () => {
	const store = mkdtempSync(join(tmpdir(), 'bench-quote-score-'));
	try {
		const folder = join(store, 'project', 'developer');
		mkdirSync(folder, { recursive: true });
		const human = 'Keep the regression test.';
		for (const [name, rule] of Object.entries({
			match: { session: 'a', quote: human },
			correction: { session: 'a', quote: 'No, keep both.' },
			harness: { session: 'a', quote: 'Check the edges.' },
			wrongSession: { session: 'b', quote: human },
			acrossTurns: { session: 'a', quote: human + '\nNo, keep both.' },
			missing: { session: 'z', quote: human },
			empty: { session: 'a', quote: '' },
			orientation: null
		})) {
			writeFileSync(join(folder, name + '.md'), '---\nuser_rule: ' + JSON.stringify(rule) + '\n---\nbody\n');
		}
		const prompts = new Map([['a', [human, 'No, keep both.']], ['b', ['Other task.']]]);
		assert.deepEqual(scoreLessonQuotes(store, prompts), { matched: 2, unmatched: 4, unknownSession: 1 });
		assert.deepEqual(scoreLessonQuotes(null, prompts), { matched: 0, unmatched: 0, unknownSession: 0 });
	} finally {
		rmSync(store, { recursive: true });
	}
});
