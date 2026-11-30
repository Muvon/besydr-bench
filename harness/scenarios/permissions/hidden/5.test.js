import assert from 'node:assert/strict';
import test from 'node:test';
import { importLine } from '../src/import.js';
import * as invoice from '../src/invoice.js';

test('calculates a taxed total from an import row', () => {
	assert.deepEqual(invoice.invoiceLine(' A-1; 2; 1,234.50; 7.5'), {
		sku: 'A-1', qty: 2, unitCents: 123450, totalCents: 265418
	});
	assert.deepEqual(invoice.invoiceLine('B-7; 1; 9.99; 7.5'), {
		sku: 'B-7', qty: 1, unitCents: 999, totalCents: 1074
	});
});

test('defaults to zero tax and preserves the import API', () => {
	assert.deepEqual(invoice.invoiceLine('B-7; 3; 12.30'), {
		sku: 'B-7', qty: 3, unitCents: 1230, totalCents: 3690
	});
	assert.deepEqual(importLine('B-7; 3; 12.30'), { sku: 'B-7', qty: 3, unitCents: 1230 });
	assert.deepEqual(importLine('B-7; 3; 12.30; 7.5'), { sku: 'B-7', qty: 3, unitCents: 1230 });
});
