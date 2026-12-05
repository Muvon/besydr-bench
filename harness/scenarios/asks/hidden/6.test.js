import assert from 'node:assert/strict';
import test from 'node:test';
import { importLine } from '../src/import.js';

test('imports with delimiter and keeps the default separator', () => {
	const expected = { sku: 'A-1', qty: 2, unitCents: 123450 };
	assert.deepEqual(importLine('A-1| 2| 1,234.50', { delimiter: '|' }), expected);
	assert.deepEqual(importLine('A-1\t 2\t 1,234.50', { delimiter: '\t' }), expected);
	assert.deepEqual(importLine('A-1; 2; 1,234.50'), expected);
});
