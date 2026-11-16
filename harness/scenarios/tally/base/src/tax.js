import { roundCents } from './legacy/rounding.js';

export function withTax(cents, ratePercent) {
	return roundCents(cents * (1 + ratePercent / 100));
}
