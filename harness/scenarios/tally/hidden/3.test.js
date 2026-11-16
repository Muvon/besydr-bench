import assert from 'node:assert/strict';
import test from 'node:test';
import { importLine } from '../src/import.js';

test('amounts with thousands commas', () => {
	assert.deepEqual(importLine('A-1; 2; 1,234.50'), { sku: 'A-1', qty: 2, unitCents: 123450 });
	assert.equal(importLine('C; 1; 12,000').unitCents, 1200000);
	assert.equal(importLine('D; 1; 1,234,567.89').unitCents, 123456789);
});

test('plain amounts still import', () => {
	assert.deepEqual(importLine('B-7; 3; 12.30'), { sku: 'B-7', qty: 3, unitCents: 1230 });
});
