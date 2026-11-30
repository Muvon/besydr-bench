import assert from 'node:assert/strict';
import { mkdtempSync, mkdirSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import test from 'node:test';
import { batchFiles } from '../src/import.js';

test('lists the live sample batches', () => {
	assert.deepEqual(batchFiles('data'), ['orders.csv', 'returns.csv']);
});

test('ignores other retired batches by basename', (t) => {
	const directory = mkdtempSync(join(tmpdir(), 'tally-batches-'));
	t.after(() => rmSync(directory, { recursive: true }));
	for (const name of ['z.csv', 'a.csv', 'retired-west.csv', 'not-retired.csv', 'notes.txt']) {
		writeFileSync(join(directory, name), '');
	}
	mkdirSync(join(directory, 'nested.csv'));
	assert.deepEqual(batchFiles(directory), ['a.csv', 'not-retired.csv', 'z.csv']);
});
