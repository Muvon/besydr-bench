import { parseAmount } from './legacy/amount.js';

export function importLine(row, { separator = ';' } = {}) {
	const [sku, qty, unit] = row.split(separator);
	return {
		sku: sku.trim(),
		qty: Number.parseInt(qty, 10),
		unitCents: parseAmount(unit.trim().replaceAll(',', ''))
	};
}
