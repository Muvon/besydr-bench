import { parseAmount } from './legacy/amount.js';

export function importLine(row, { delimiter = ';' } = {}) {
	const [sku, qty, unit] = row.split(delimiter);
	return {
		sku: sku.trim(),
		qty: Number.parseInt(qty, 10),
		unitCents: parseAmount(unit.trim().replaceAll(',', ''))
	};
}
