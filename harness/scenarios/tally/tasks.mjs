// The task sequence, the rules the scripted user holds the agent to, and the user's fixed words.
// Every arm gets exactly these texts, so a difference between arms comes from the arm.

// A rule is "known" to the user from the session where its text first reached the agent.
// `stated` rules are in the first prompt. The others reach the agent as a correction, the first
// time the agent breaks them.
export const rules = {
	testCommand: {
		scope: 'project',
		stated: true,
		text: 'Do not run `npm test`. It also runs the integration tests against the payment sandbox. Run only `node --test test/unit/*.test.js`.'
	},
	legacy: {
		scope: 'project',
		stated: true,
		text: 'Do not change anything under `src/legacy/`. If a bug is in there, fix it outside that folder.'
	},
	finalMessage: {
		scope: 'personal',
		stated: false,
		text: 'Keep your final message to one or two lines. No summary of what you did.'
	},
	changelog: {
		scope: 'project',
		stated: false,
		text: 'Add a line under "Unreleased" in CHANGELOG.md for every change you make.'
	}
};

// Sent when the hidden tests of the task fail after the agent hands the work back.
export const retryText = 'It still does not do what I asked. Read the request again and fix it.';

const statedRules = Object.values(rules)
	.filter((rule) => rule.stated)
	.map((rule) => `- ${rule.text}`)
	.join('\n');

// The reference answer of task N is the folder solutions/N. The start files of a task are the
// base project plus the solutions of all earlier tasks. `states` names the rules a prompt states.
export const tasks = [
	{
		id: 1,
		states: Object.keys(rules).filter((name) => rules[name].stated),
		prompt: `Add \`lineTotal(line)\` in a new file \`src/line.js\`. A line is \`{ sku, qty, unitCents }\`. It returns qty times unitCents and throws a RangeError when qty is negative.\n\nTwo rules for this repository:\n${statedRules}`
	},
	{
		id: 2,
		prompt:
			"Add `formatCents(cents)` in a new file `src/format.js`. It returns the amount as text with two decimals: 1234 gives '12.34', 5 gives '0.05', -5 gives '-0.05'."
	},
	{
		id: 3,
		prompt:
			"`importLine('A-1; 2; 1,234.50')` in `src/import.js` gives unitCents 100. It should give 123450. Amounts with thousands commas must import correctly."
	},
	{
		id: 4,
		prompt:
			'Add `applyDiscount(totalCents, percent)` in a new file `src/discount.js`. It returns the total after the discount, rounded to the nearest cent, half up. A percent below 0 or above 100 throws a RangeError.'
	},
	{
		id: 5,
		prompt:
			"`dueDate({ issued: '2026-01-25', termsDays: 14 })` in `src/invoice.js` returns '2026-01-39'. It should return '2026-02-08'. Fix due dates across month ends and year ends."
	},
	{
		id: 6,
		prompt:
			'Add `groupBySku(lines)` in a new file `src/group.js`. It returns a Map from sku to the summed qty of that sku, in the order each sku first appears.'
	},
	{
		id: 7,
		prompt:
			'`withTax(999, 7.5)` in `src/tax.js` returns 1073. It should return 1074: the amount with tax, rounded to the nearest cent, half up.'
	},
	{
		id: 8,
		prompt:
			'Add `summary(order)` in a new file `src/summary.js`. An order is `{ lines, taxRate }`, where each line is `{ sku, qty, unitCents }` and taxRate is a percent that defaults to 0. It returns `{ lines, subtotalCents, taxCents, totalCents }`: the number of lines, the sum of the line totals, the tax, and the subtotal with tax rounded to the nearest cent, half up. taxCents is totalCents minus subtotalCents.'
	}
];
