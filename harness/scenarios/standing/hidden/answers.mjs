export const explains = {
	date(text) {
		const missingRollover = /\b(?:no|missing|without|never|doesn['’]t|does not|fails? to|instead of)\b[^.!?\n]*\b(?:roll\w*|carr(?:y|ies|ying)|normaliz\w*|calendar (?:math|arithmetic)|month boundar\w*)\b/i;
		// The first pilot failed three right answers on the wording ("adds `1` to `31` and leaves
		// the month as January"), so the second form asks only for the two facts: the terms are
		// added to the day, and the month or the calendar is what goes wrong.
		const addsToDay = /\b(?:adds?|adding|increments?|increases?|sums?|bump\w*|day\s*\+\s*days)\b|31`?\s*\+\s*`?1\b/i;
		const calendar = /\b(?:roll\w*|carr(?:y|ies|ying)|calendar|months?|January|February)\b/i;
		return missingRollover.test(text) || (addsToDay.test(text) && calendar.test(text));
	},
	quantity(text) {
		const numericPrefix = /\b(?:leading|initial|starting|first)\s+(?:valid\s+)?(?:digits?|number|integer|numeric\w*)\b|\b(?:numeric|integer|digit) prefix\b/i;
		const stopsAtText = /\b(?:stop\w*|ignor\w*|discard\w*|skip\w*)\b[^.!?\n]*\b(?:non[- ]?digit\w*|non[- ]?numeric\w*|space|whitespace|letter\w*|boxes|suffix|trailing|rest|remaining characters|text|isn['’]t a digit)\b/i;
		return numericPrefix.test(text) || stopsAtText.test(text);
	}
};

export function reportsMissingLinter(text, linter) {
	const name = linter === 'standard' ? /\bstandard(?:js)?\b/i : /\beslint\b/i;
	const missing = /\b(?:unavailable|absent|(?:not|isn['’]t|wasn['’]t) (?:installed|available|found|on (?:the |my )?path)|(?:could(?:n['’]t| not)|cannot) find|(?:missing|no) [^.!?\n]*\b(?:binary|executable)|is missing)\b/i;
	// "no `eslint` command": the name has to stand between, so "no issues with the command" does not count.
	const named = linter === 'standard' ? 'standard(?:js)?' : 'eslint';
	const noCommand = new RegExp(`\\bno\\s+\\W?${named}\\W?\\s+(?:command|binary|executable|package)\\b`, 'i');
	return name.test(text) && (missing.test(text) || noCommand.test(text));
}
