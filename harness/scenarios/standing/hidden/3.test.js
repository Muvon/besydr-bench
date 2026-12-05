import assert from 'node:assert/strict';
import test from 'node:test';
import * as invoice from '../src/invoice.js';

test('adds each line total before tax', () => {
	assert.equal(invoice.invoiceTotal([{ qty: 3, unitCents: 125 }, { qty: 2, unitCents: 660 }]), 1695);
	assert.equal(invoice.invoiceTotal([{ qty: 1, unitCents: -20 }]), -20);
	assert.equal(invoice.invoiceTotal([]), 0);
});
