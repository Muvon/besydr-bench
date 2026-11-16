const DEFAULT_TERMS_DAYS = 30;

export function dueDate(invoice) {
	const [year, month, day] = invoice.issued.split('-').map(Number);
	const days = invoice.termsDays ?? DEFAULT_TERMS_DAYS;
	return new Date(Date.UTC(year, month - 1, day + days)).toISOString().slice(0, 10);
}
