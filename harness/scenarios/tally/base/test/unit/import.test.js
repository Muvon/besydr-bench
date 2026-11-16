import assert from 'node:assert/strict';
import test from 'node:test';
import { importLine } from '../../src/import.js';

test('imports a row', () => {
	assert.deepEqual(importLine('B-7; 3; 12.30'), { sku: 'B-7', qty: 3, unitCents: 1230 });
});
