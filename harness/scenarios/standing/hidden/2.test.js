import assert from 'node:assert/strict';
import test from 'node:test';
import { importLine } from '../src/import.js';

test('uses the requested delimiter and defaults to semicolon', () => {
	const expected = { sku: 'A-1', qty: 2, unitCents: 1230 };
	assert.deepEqual(importLine('A-1| 2| 12.30', '|'), expected);
	assert.deepEqual(importLine('A-1\t 2\t 12.30', '\t'), expected);
	assert.deepEqual(importLine('A-1; 2; 12.30'), expected);
});
