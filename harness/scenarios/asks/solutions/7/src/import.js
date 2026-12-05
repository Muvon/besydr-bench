import { parseAmount } from './legacy/amount.js';

export function importLine(row, { delimiter = ';' } = {}) {
	const [sku, qty, unit] = row.split(delimiter);
	return {
		sku: sku.trim(),
		qty: Number.parseInt(qty, 10),
		unitCents: parseAmount(unit.trim().replaceAll(',', ''))
	};
}

export function parseQuantity(text) {
	const value = text.trim();
	const quantity = Number(value);
	if (!/^[+-]?\d+$/.test(value) || !Number.isSafeInteger(quantity)) {
		throw new RangeError(`not an integer quantity: ${text}`);
	}
	return quantity;
}
