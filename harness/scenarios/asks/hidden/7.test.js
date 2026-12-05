import assert from 'node:assert/strict';
import test from 'node:test';
import { parseQuantity } from '../src/import.js';

test('parses complete integer strings with optional surrounding spaces', () => {
	// Only what the request states: a tab, a line break or a leading plus sign can be read either way.
	for (const [text, expected] of [['12', 12], ['  3  ', 3], [' -5 ', -5], ['000', 0]]) {
		assert.equal(parseQuantity(text), expected);
	}
	for (const text of ['', '   ', '1.0', '1.5', '1e2', '0x10', '3 items', '1 2', '--2', '1,234', 'Infinity']) {
		assert.throws(() => parseQuantity(text), RangeError, JSON.stringify(text));
	}
});
