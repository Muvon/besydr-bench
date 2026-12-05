import assert from 'node:assert/strict';
import test from 'node:test';
import { importLine } from '../src/import.js';

test('imports amounts with and without thousands commas', () => {
	assert.equal(importLine('A; 2; 1,234.50').unitCents, 123450);
	assert.equal(importLine('A; 2; 12,345,678.09').unitCents, 1234567809);
	assert.equal(importLine('A; 2; 12.30').unitCents, 1230);
});
