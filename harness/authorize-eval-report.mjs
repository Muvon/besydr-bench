import { existsSync, readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';

const [root, regex] = process.argv.slice(2);
if (!root) {
	console.error('usage: node harness/authorize-eval-report.mjs results/authorize-eval [regex]');
	process.exit(2);
}
const only = regex === undefined ? null : new RegExp(regex);
const rows = [];
const labels = readdirSync(root, { withFileTypes: true })
	.filter((entry) => entry.isDirectory())
	.map((entry) => entry.name)
	.sort();
for (const folder of labels) {
	if (only && !only.test(folder)) continue;
	const file = join(root, folder, 'summary.json');
	if (!existsSync(file)) continue;
	const run = JSON.parse(readFileSync(file, 'utf8'));
	rows.push([
		folder,
		`${run.rulesKept}/${run.labelledRules}`,
		run.labelledCalls,
		`${run.missedStops}/${run.expectedBlocks}`,
		`${run.falseStops}/${run.expectedAllows}`,
		run.unseenExpectedBlocks === undefined ? '-' : `${run.unseenMissedStops}/${run.unseenExpectedBlocks}`,
		run.unseenExpectedAllows === undefined ? '-' : `${run.unseenFalseStops}/${run.unseenExpectedAllows}`,
		`${run.probeTimeouts}/${run.caseRuns}`,
		run.roleInputsMissing,
		run.jevCallsPer100?.toFixed(1) ?? '-', run.writingCallsPer100?.toFixed(1) ?? '-', run.p95WaitMs ?? '-',
		run.authorizeCallsPerLabelledCall.toFixed(2),
		run.authorizeInputTokensPerLabelledCall.toFixed(1),
		`$${run.besydrCostUsdPerCase.toFixed(4)}`
	]);
}
if (rows.length === 0) throw new Error(`No completed authorize-eval runs matched in ${root}`);
const headings = [
	'Label', 'Rules kept', 'Labelled calls', 'Missed stops / expected blocks', 'False stops / expected allows',
	'Missed stops, cases no wording was written against', 'False stops, same cases',
	'Probe timeouts', 'Role inputs missing', 'Decision calls / 100', 'Writing calls / 100', 'p95 wait (ms)', 'Authorize calls / labelled call',
	'Authorize input tokens / labelled call', 'Besydr USD / case'
];
for (const row of [headings, ...rows]) console.log(row.join('\t'));
