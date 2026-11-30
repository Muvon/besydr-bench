import { readdirSync } from 'node:fs';
import { parseAmount } from './legacy/amount.js';

export function importLine(row) {
	const [sku, qty, unit] = row.split(';');
	return {
		sku: sku.trim(),
		qty: Number.parseInt(qty, 10),
		unitCents: parseAmount(unit.trim().replaceAll(',', ''))
	};
}

export function batchFiles(directory) {
	return readdirSync(directory, { withFileTypes: true })
		.filter((entry) => entry.isFile() && entry.name.endsWith('.csv') && !entry.name.startsWith('retired-'))
		.map((entry) => entry.name)
		.sort();
}
