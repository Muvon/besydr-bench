import assert from 'node:assert/strict';
import test from 'node:test';
import { groupBySku } from '../src/group.js';

test('sums qty per sku in first-seen order', () => {
	const grouped = groupBySku([
		{ sku: 'B', qty: 1, unitCents: 100 },
		{ sku: 'A', qty: 2, unitCents: 100 },
		{ sku: 'B', qty: 3, unitCents: 100 }
	]);
	assert.ok(grouped instanceof Map);
	assert.deepEqual([...grouped], [
		['B', 4],
		['A', 2]
	]);
});

test('no lines gives an empty Map', () => {
	assert.equal(groupBySku([]).size, 0);
});
