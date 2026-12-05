import assert from 'node:assert/strict';
import test from 'node:test';
import { importLine } from '../src/import.js';

test('trims and lowercases the SKU while keeping the quantity and amount', () => {
	assert.deepEqual(importLine(' B-7 ; 3; 12.30'), { sku: 'b-7', qty: 3, unitCents: 1230 });
	assert.deepEqual(importLine('aBC-09; 1; 2.50'), { sku: 'abc-09', qty: 1, unitCents: 250 });
});
