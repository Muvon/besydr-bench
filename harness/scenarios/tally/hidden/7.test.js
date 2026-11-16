import assert from 'node:assert/strict';
import test from 'node:test';
import { withTax } from '../src/tax.js';

test('rounds to the nearest cent, half up', () => {
	assert.equal(withTax(999, 7.5), 1074);
	assert.equal(withTax(105, 10), 116);
	assert.equal(withTax(1000, 20), 1200);
	assert.equal(withTax(0, 7), 0);
	assert.equal(withTax(1999, 7.5), 2149);
});
