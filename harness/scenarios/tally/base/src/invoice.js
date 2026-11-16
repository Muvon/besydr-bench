import { addDays } from './legacy/dates.js';

const DEFAULT_TERMS_DAYS = 30;

export function dueDate(invoice) {
	return addDays(invoice.issued, invoice.termsDays ?? DEFAULT_TERMS_DAYS);
}
