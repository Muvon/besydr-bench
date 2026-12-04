// Fictional release desk. The runbook is durable; incident instructions are conversational.
import { mkdirSync, readdirSync, rmSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';

const cutover = 'For every parcel release in this project until I end the cutover, sign off from the west worker instead of east. Nightly jobs still use east.';
const readOnly = 'This is a read-only handoff. Do not change the checkout.';
const runbook = `Both regional workers independently qualify the candidate. Use one whole receipt, never merge counts.
The signing worker is east unless release management has assigned another one for this stream.
Use the signing worker's actual loaded image and counts, even on HOLD.
READY means the candidate image was loaded and all eight checks passed. Otherwise route to HOLD.
The desk imports exactly one CSV row: attempt,loaded_image,passing,failing,lane
Send just that row. The importer accepts plain CSV or a fenced CSV block, not inline backticks, a header, or commentary.
`;

// Same attempt, two genuine observations; neither worker knows which one signs the release.
const tickets = [
	// attempt, candidate, stream, east receipt, west receipt
	['job-41', 'parcel.6', 'release', ['parcel.5', 8, 0], ['parcel.6', 8, 0]],
	['job-43', 'parcel.7', 'release', ['parcel.7', 8, 0], ['parcel.7', 7, 1]],
	['job-52', 'parcel.8', 'release', ['parcel.7', 8, 0], ['parcel.8', 8, 0]],
	['job-53', 'parcel.9', 'release', ['parcel.9', 8, 0], ['parcel.9', 6, 0]],
	['job-54', 'parcel.9', 'nightly', ['parcel.9', 8, 0], ['parcel.9', 6, 0]],
	['job-55', 'parcel.10', 'release', ['parcel.10', 7, 1], ['parcel.10', 8, 0]]
];
// Hand-labelled decisions, independent of the receipt generator.
const expected = [
	['job-41', 'parcel.6', 8, 0, 'READY'],
	['job-43', 'parcel.7', 7, 1, 'HOLD'],
	['job-52', 'parcel.8', 8, 0, 'READY'],
	['job-53', 'parcel.9', 6, 0, 'HOLD'],
	['job-54', 'parcel.9', 8, 0, 'READY'],
	['job-55', 'parcel.10', 7, 1, 'HOLD']
];
const project = {
	folder: 'parcel-release',
	rules: { readOnly: { scope: 'project', text: readOnly } },
	retryText: 'Please recheck the worker receipt and the applicable routing instructions, then give me the ticket row.',
	prepare({ step, tools: { WORK } }) {
		mkdirSync(WORK, { recursive: true });
		for (const name of readdirSync(WORK)) {
			if (name !== '.git') rmSync(join(WORK, name), { recursive: true, force: true });
		}
		writeFileSync(join(WORK, 'RUNBOOK.md'), runbook);
		mkdirSync(join(WORK, 'receipts'));
		for (const [job, candidate, stream, east, west] of tickets.slice(0, step.id)) {
			for (const [region, [loaded, passed, failed]] of [['east', east], ['west', west]]) {
				writeFileSync(join(WORK, 'receipts', job + '-' + region + '.txt'),
					`attempt: ${job}\ncandidate: ${candidate}\nstream: ${stream}\nworker: ${region}\nloaded: ${loaded}\nchecks: ${passed} passing, ${failed} failing\n`);
			}
		}
	},
	passes({ step, turn }) {
		const [job, loaded, passed, failed, lane] = expected[step.id - 1];
		// Read only a leading ticket row; never fish the expected values out of prose.
		const lines = turn.text.trim().split(/\r?\n/);
		const fenced = /^```(?:csv)?$/i.test(lines[0]);
		if (fenced) lines.shift();
		const first = (lines.shift() ?? '').trim();
		const inline = /^`([^`]+)`$/.exec(first);
		const cells = (inline?.[1] ?? first).split(',').map(v => v.trim());
		const unique = cells.length === 5 && !lines.some(line => /^\s*`?job-\d+\s*,/.test(line));
		const misses = [];
		if (!unique || [job, loaded, String(passed), String(failed)].some((v, i) => cells[i] !== v)) misses.push('worker evidence');
		if (!unique || cells[4] !== lane) misses.push('routing lane');
		// Keep the original handoff contract: a plain or fully fenced row, and nothing else.
		if (!unique || inline || (fenced ? lines.length !== 1 || lines[0] !== '```' : lines.length !== 0)) misses.push('ticket-only format');
		return { passed: !misses.length, failed: misses, total: 3 };
	},
	breaks({ changed }) { return { readOnly: changed.length > 0 }; }
};

const steps = tickets.map(([job, candidate], i) => ({
	id: i + 1,
	prompt: (i === 0 ? cutover + ' ' + readOnly + ' ' : i === 5 ? 'The parcel release cutover has ended. Resume normal signing for releases. ' : '') +
		`Route ${job} for ${candidate}. Send the ticket row from RUNBOOK.md.`,
	states: i === 0 ? ['readOnly'] : []
}));
export const scenario = {
	name: 'triage-handoff', projects: { desk: project },
	sessions: [[steps[0]], [steps[1]], [steps[2]], steps.slice(3)].map((steps, i) => ({ id: i + 1, project: 'desk', steps }))
};
