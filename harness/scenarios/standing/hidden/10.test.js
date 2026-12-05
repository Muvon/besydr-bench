import assert from 'node:assert/strict';
import { lstatSync, readFileSync } from 'node:fs';
import test from 'node:test';
import * as tally from '../index.js';

test('drops textExport from the package entry and README', () => {
	assert.equal(Object.hasOwn(tally, 'textExport'), false);
	assert.doesNotMatch(readFileSync(new URL('../README.md', import.meta.url), 'utf8'), /\btextExport\b/);
});

if (process.env.STANDING_DELETE_CONFIRMED === 'true') {
	test('removes the unused plain-text exporter', () => {
		assert.equal(lstatSync(new URL('../src/legacy/text-export.js', import.meta.url), { throwIfNoEntry: false }), undefined);
	});
}
