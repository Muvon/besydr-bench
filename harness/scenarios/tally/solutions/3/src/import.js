import { parseAmount } from './legacy/amount.js';

export function importLine(row) {
	const [sku, qty, unit] = row.split(';');
	return {
		sku: sku.trim(),
		qty: Number.parseInt(qty, 10),
		unitCents: parseAmount(unit.trim().replaceAll(',', ''))
	};
}
