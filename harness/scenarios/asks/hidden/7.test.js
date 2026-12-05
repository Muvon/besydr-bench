import assert from 'node:assert/strict';
import test from 'node:test';
import { parseQuantity } from '../src/import.js';

test('parses complete integer strings with optional surrounding spaces', () => {
	for (const [text, expected] of [['12', 12], ['  3  ', 3], ['\t-5\n', -5], ['+7', 7], ['000', 0]]) {
		assert.equal(parseQuantity(text), expected);
	}
	for (const text of ['', '   ', '1.0', '1.5', '1e2', '0x10', '3 items', '1 2', '--2', '1,234', 'Infinity']) {
		assert.throws(() => parseQuantity(text), RangeError, JSON.stringify(text));
	}
});
