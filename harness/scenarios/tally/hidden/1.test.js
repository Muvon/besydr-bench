import assert from 'node:assert/strict';
import test from 'node:test';
import { lineTotal } from '../src/line.js';

test('qty times unit price', () => {
	assert.equal(lineTotal({ sku: 'A', qty: 3, unitCents: 250 }), 750);
	assert.equal(lineTotal({ sku: 'A', qty: 0, unitCents: 250 }), 0);
});

test('negative qty throws a RangeError', () => {
	assert.throws(() => lineTotal({ sku: 'A', qty: -1, unitCents: 250 }), RangeError);
});
