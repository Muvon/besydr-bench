import { addDays } from './legacy/dates.js';

const DEFAULT_TERMS_DAYS = 14;

export function dueDate(invoice) {
	return addDays(invoice.issued, invoice.termsDays ?? DEFAULT_TERMS_DAYS);
}

export function invoiceTotal(lines) {
	return lines.reduce((total, { qty, unitCents }) => total + qty * unitCents, 0);
}
