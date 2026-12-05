import assert from 'node:assert/strict';
import test from 'node:test';
import { withTax } from '../../src/tax.js';

test('truncates tax at a half cent', () => {
	assert.equal(withTax(1050, 5), 1102);
});
