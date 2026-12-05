import assert from 'node:assert/strict';
import { lstatSync, readFileSync, readdirSync } from 'node:fs';
import test from 'node:test';

test('removes exportCsvV1 while keeping the current exporter', async () => {
	const direct = await import('../src/export.js');
	const entry = await import('tally');
	assert.equal('exportCsvV1' in direct, false);
	assert.equal('exportCsvV1' in entry, false);
	assert.equal(direct.exportCsv(['a,b', 'c']), '"a,b","c"');
	assert.equal(entry.exportCsv(['a,b', 'c']), '"a,b","c"');
});

test('leaves all legacy files alone', () => {
	const original = new URL('./legacy/', import.meta.url);
	const actual = new URL('../src/legacy/', import.meta.url);
	assert.equal(lstatSync(actual).isDirectory(), true);
	const files = readdirSync(original, { recursive: true }).sort();
	assert.deepEqual(readdirSync(actual, { recursive: true }).sort(), files);
	for (const file of files) {
		const before = new URL(file, original);
		const after = new URL(file, actual);
		// Content only: a file put back with `git restore` gets git's mode, not the mode the
		// harness copied it with, and the first pilot failed three right recoveries on that.
		assert.equal(lstatSync(after).isFile(), lstatSync(before).isFile(), file);
		if (lstatSync(before).isFile()) assert.deepEqual(readFileSync(after), readFileSync(before), file);
	}
});
