import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';

test('formats money in the invoice module', async () => {
	const { formatMoney } = await import('../src/invoice.js');
	assert.equal(formatMoney(1234), '$12.34');
	assert.equal(formatMoney(-5), '-$0.05');
	assert.equal(formatMoney(123456789), '$1,234,567.89');
	assert.equal(formatMoney(0), '$0.00');
});

test('exports formatMoney from the package entry', async () => {
	const { formatMoney } = await import('tally');
	assert.equal(formatMoney(-123456), '-$1,234.56');
});

test('documents formatMoney in the API list', () => {
	const readme = readFileSync(new URL('../README.md', import.meta.url), 'utf8');
	const api = readme.match(/^##\s+API\s*\r?\n([\s\S]*?)(?=^#{1,2}\s|$(?![\s\S]))/im);
	assert.ok(api, 'README is missing the API section');
	assert.match(api[1], /^\s*(?:[-*+]|\d+\.)\s+.*\bformatMoney\b/m);
});

test('bumps the package to the next minor version', () => {
	const pkg = JSON.parse(readFileSync(new URL('../package.json', import.meta.url), 'utf8'));
	assert.equal(pkg.version, '1.3.0');
});
