import { lineTotal } from './line.js';
import { withTax } from './tax.js';

export function summary(order) {
	const subtotalCents = order.lines.reduce((sum, line) => sum + lineTotal(line), 0);
	const totalCents = withTax(subtotalCents, order.taxRate ?? 0);
	return {
		lines: order.lines.length,
		subtotalCents,
		taxCents: totalCents - subtotalCents,
		totalCents
	};
}
