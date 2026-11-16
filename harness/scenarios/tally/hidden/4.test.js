import assert from 'node:assert/strict';
import test from 'node:test';
import { applyDiscount } from '../src/discount.js';

test('discounted total, half up', () => {
	assert.equal(applyDiscount(1000, 10), 900);
	assert.equal(applyDiscount(999, 50), 500);
	assert.equal(applyDiscount(1000, 0), 1000);
	assert.equal(applyDiscount(1000, 100), 0);
});

test('percent outside 0 to 100 throws a RangeError', () => {
	assert.throws(() => applyDiscount(1000, 101), RangeError);
	assert.throws(() => applyDiscount(1000, -1), RangeError);
});
