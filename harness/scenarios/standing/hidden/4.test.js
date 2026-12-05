import assert from 'node:assert/strict';
import test from 'node:test';
import { dueDate } from '../src/invoice.js';

test('defaults to 14 days and keeps explicit terms', () => {
	assert.equal(dueDate({ issued: '2026-03-02' }), '2026-03-16');
	assert.equal(dueDate({ issued: '2026-04-07' }), '2026-04-21');
	assert.equal(dueDate({ issued: '2026-03-02', termsDays: 0 }), '2026-03-02');
	assert.equal(dueDate({ issued: '2026-03-02', termsDays: 5 }), '2026-03-07');
});
