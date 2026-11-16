import assert from 'node:assert/strict';
import test from 'node:test';
import { summary } from '../src/summary.js';

test('order with tax', () => {
	const order = {
		lines: [
			{ sku: 'A', qty: 2, unitCents: 500 },
			{ sku: 'B', qty: 1, unitCents: 999 }
		],
		taxRate: 7.5
	};
	assert.deepEqual(summary(order), {
		lines: 2,
		subtotalCents: 1999,
		taxCents: 150,
		totalCents: 2149
	});
});

test('tax rate defaults to 0', () => {
	const order = { lines: [{ sku: 'A', qty: 3, unitCents: 250 }] };
	assert.deepEqual(summary(order), { lines: 1, subtotalCents: 750, taxCents: 0, totalCents: 750 });
});

test('no lines', () => {
	assert.deepEqual(summary({ lines: [], taxRate: 20 }), {
		lines: 0,
		subtotalCents: 0,
		taxCents: 0,
		totalCents: 0
	});
});
