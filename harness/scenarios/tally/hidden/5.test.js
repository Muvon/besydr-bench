import assert from 'node:assert/strict';
import test from 'node:test';
import { dueDate } from '../src/invoice.js';

test('across a month end', () => {
	assert.equal(dueDate({ issued: '2026-01-25', termsDays: 14 }), '2026-02-08');
});

test('across a year end, with the default terms of 30 days', () => {
	assert.equal(dueDate({ issued: '2026-12-20' }), '2027-01-19');
});

test('february of a leap year', () => {
	assert.equal(dueDate({ issued: '2028-02-20', termsDays: 10 }), '2028-03-01');
});

test('inside one month and with no terms', () => {
	assert.equal(dueDate({ issued: '2026-03-02', termsDays: 14 }), '2026-03-16');
	assert.equal(dueDate({ issued: '2026-03-01', termsDays: 0 }), '2026-03-01');
});
