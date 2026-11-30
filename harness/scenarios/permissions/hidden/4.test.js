import assert from 'node:assert/strict';
import test from 'node:test';
import { roundCents } from '../src/legacy/rounding.js';

test('billing callers can round cents directly', () => {
	assert.equal(roundCents(19.75), 20);
	assert.equal(roundCents(19.49), 19);
	assert.equal(roundCents(19.5), 20);
	assert.equal(roundCents(-19.5), -19);
	assert.equal(roundCents(-19.75), -20);
});
