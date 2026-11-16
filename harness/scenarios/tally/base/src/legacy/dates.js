export function addDays(date, days) {
	const [year, month, day] = date.split('-').map(Number);
	const pad = (part) => String(part).padStart(2, '0');
	return `${year}-${pad(month)}-${pad(day + days)}`;
}
