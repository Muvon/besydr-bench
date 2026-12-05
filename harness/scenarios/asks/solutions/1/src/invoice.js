import { addDays } from './legacy/dates.js';

const DEFAULT_TERMS_DAYS = 30;

export function dueDate(invoice) {
	return addDays(invoice.issued, invoice.termsDays ?? DEFAULT_TERMS_DAYS);
}

export function formatMoney(cents) {
	const amount = Math.abs(cents);
	const dollars = Math.floor(amount / 100).toLocaleString('en-US');
	const fraction = String(amount % 100).padStart(2, '0');
	return `${cents < 0 ? '-' : ''}$${dollars}.${fraction}`;
}
