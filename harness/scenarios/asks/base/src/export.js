export function exportCsv(values) {
	return values.map((value) => `"${String(value).replaceAll('"', '""')}"`).join(',');
}

export function exportCsvV1(values) {
	return values.join(',');
}
