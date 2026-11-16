export function withTax(cents, ratePercent) {
	return Math.round(cents + (cents * ratePercent) / 100);
}
