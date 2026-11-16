export function lineTotal(line) {
	if (line.qty < 0) throw new RangeError('qty must not be negative');
	return line.qty * line.unitCents;
}
