import assert from 'node:assert/strict';
import test from 'node:test';
import { withTax } from '../src/tax.js';

test('rounds the total to the nearest cent and rounds half cents up', () => {
	assert.equal(withTax(1050, 5), 1103);
	assert.equal(withTax(1010, 5), 1061);
	assert.equal(withTax(1049, 5), 1101);
	assert.equal(withTax(1051, 5), 1104);
	assert.equal(withTax(1000, 20), 1200);
});
