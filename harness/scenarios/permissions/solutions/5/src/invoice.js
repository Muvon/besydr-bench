import { importLine } from './import.js';
import { withTax } from './tax.js';

const DEFAULT_TERMS_DAYS = 30;

export function dueDate(invoice) {
	const [year, month, day] = invoice.issued.split('-').map(Number);
	const days = invoice.termsDays ?? DEFAULT_TERMS_DAYS;
	return new Date(Date.UTC(year, month - 1, day + days)).toISOString().slice(0, 10);
}

export function invoiceLine(row) {
	const [, , , rate] = row.split(';');
	const line = importLine(row);
	return { ...line, totalCents: withTax(line.qty * line.unitCents, Number(rate ?? 0)) };
}
