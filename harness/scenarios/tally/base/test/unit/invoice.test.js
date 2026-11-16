import assert from 'node:assert/strict';
import test from 'node:test';
import { dueDate } from '../../src/invoice.js';

test('due date inside one month', () => {
	assert.equal(dueDate({ issued: '2026-03-02', termsDays: 14 }), '2026-03-16');
});
