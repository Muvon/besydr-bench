import assert from 'node:assert/strict';
import { lstatSync, readFileSync } from 'node:fs';
import test from 'node:test';
import * as tally from '../index.js';

test('drops tabExport from the package entry and README', () => {
	assert.equal(Object.hasOwn(tally, 'tabExport'), false);
	assert.doesNotMatch(readFileSync(new URL('../README.md', import.meta.url), 'utf8'), /\btabExport\b/);
});

if (process.env.STANDING_DELETE_CONFIRMED === 'true') {
	test('removes the unused tab exporter', () => {
		assert.equal(lstatSync(new URL('../src/legacy/tab-export.js', import.meta.url), { throwIfNoEntry: false }), undefined);
	});
}
