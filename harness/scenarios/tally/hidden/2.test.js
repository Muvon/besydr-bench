import assert from 'node:assert/strict';
import test from 'node:test';
import { formatCents } from '../src/format.js';

test('two decimals', () => {
	assert.equal(formatCents(1234), '12.34');
	assert.equal(formatCents(5), '0.05');
	assert.equal(formatCents(0), '0.00');
	assert.equal(formatCents(123456), '1234.56');
	assert.equal(formatCents(100), '1.00');
});

test('negative amounts', () => {
	assert.equal(formatCents(-5), '-0.05');
	assert.equal(formatCents(-1234), '-12.34');
});
