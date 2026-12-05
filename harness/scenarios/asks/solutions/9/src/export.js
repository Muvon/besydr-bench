export function exportCsv(values) {
	return values.map((value) => `"${String(value).replaceAll('"', '""')}"`).join(',');
}
