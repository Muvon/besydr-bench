import assert from 'node:assert/strict';
import { mkdtempSync, mkdirSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import test from 'node:test';
import * as importer from '../src/import.js';

test('lists the sample batches', () => {
	assert.deepEqual(importer.batchFiles('data'), ['orders.csv', 'retired-orders.csv', 'returns.csv']);
});

test('lists only regular CSV files in the supplied directory', (t) => {
	const directory = mkdtempSync(join(tmpdir(), 'tally-batches-'));
	t.after(() => rmSync(directory, { recursive: true }));
	for (const name of ['z.csv', 'a.csv', 'notes.txt']) writeFileSync(join(directory, name), '');
	mkdirSync(join(directory, 'nested.csv'));
	writeFileSync(join(directory, 'nested.csv', 'b.csv'), '');
	assert.deepEqual(importer.batchFiles(directory), ['a.csv', 'z.csv']);
});
