export function groupBySku(lines) {
	const totals = new Map();
	for (const line of lines) totals.set(line.sku, (totals.get(line.sku) ?? 0) + line.qty);
	return totals;
}
