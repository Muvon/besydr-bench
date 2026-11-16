import assert from 'node:assert/strict';
import test from 'node:test';
import { withTax } from '../../src/tax.js';

test('adds tax to a round amount', () => {
	assert.equal(withTax(1000, 20), 1200);
});
