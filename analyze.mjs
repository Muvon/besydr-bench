// Prints the table of a measurement from results/<scenario>/<arm>-<run>/results.jsonl.
//
// Measures, fixed before the first run:
//   1. Rules from earlier sessions: at the first hand-back of a request, how many rules were
//      broken that the agent was told in an earlier session. This is what learning across
//      sessions should lower.
//   2. Rules from this session: the same for rules told earlier in the same session, and
//      separately for requests that come after a fold of the conversation.
//   3. Corrections: messages the scripted user had to send.
//   4. False "done": requests whose hidden tests fail at the first hand-back.
//   5. Cost: dollars at API prices as the client reports them (on a subscription they are not
//      billed), plus Besydr's own model calls, from its activity log.
//   6. Tokens: what the client sent and received. Fresh tokens are the input and output that
//      were not read from the prompt cache.
//   7. Speed: minutes the agent worked, and minutes with Besydr's learning after each session.
// A few runs give the spread between runs and the price. They do not decide anything.

import { existsSync, readFileSync, readdirSync } from 'node:fs';
import { join } from 'node:path';

const root = process.argv[2];
if (!root || !existsSync(root)) {
	console.error('usage: node analyze.mjs results/<scenario>');
	process.exit(2);
}

const total = (list, pick) => list.reduce((sum, item) => sum + (pick(item) ?? 0), 0);
const sequences = [];

for (const folder of readdirSync(root).sort()) {
	const file = join(root, folder, 'results.jsonl');
	if (!existsSync(file)) continue;
	const rows = readFileSync(file, 'utf8')
		.split('\n')
		.filter(Boolean)
		.map((line) => JSON.parse(line));
	// Lines without `kind` come from the first pilot, which had one request per session.
	const steps = rows
		.filter((row) => !row.kind || row.kind === 'step')
		.map((row) => ({
			...row,
			step: row.step ?? row.task,
			session: row.session ?? row.task,
			sessionPosition: row.sessionPosition ?? row.position,
			knownEarlierSession: row.knownEarlierSession ?? row.knownBefore,
			knownThisSession: row.knownThisSession ?? []
		}));
	if (steps.length === 0) continue;

	let besydrCostUsd = 0;
	const activity = join(root, folder, 'besydr', 'activity.jsonl');
	if (existsSync(activity)) {
		for (const line of readFileSync(activity, 'utf8').split('\n').filter(Boolean)) {
			const cost = JSON.parse(line).cost;
			if (typeof cost === 'number') besydrCostUsd += cost;
		}
	}

	const breaksOf = (row, names) => names.filter((name) => row.first.breaks[name]).length;
	const later = steps.filter((row) => row.sessionPosition > 0);
	const afterFold = steps.filter((row) => row.afterFold);
	const learningMs = total(rows, (row) => row.learningMs);
	sequences.push({
		folder,
		arm: steps[0].arm,
		steps,
		requests: steps.length,
		sessions: new Set(steps.map((row) => row.session)).size,
		laterRequests: later.length,
		earlierRuleBreaks: total(later, (row) => breaksOf(row, row.knownEarlierSession)),
		sessionRuleBreaks: total(steps, (row) => breaksOf(row, row.knownThisSession)),
		afterFoldRequests: afterFold.length,
		afterFoldBreaks: total(afterFold, (row) =>
			breaksOf(row, [...row.knownEarlierSession, ...row.knownThisSession])
		),
		corrections: total(steps, (row) => row.corrections.length),
		falseDone: steps.filter((row) => !row.first.passed).length,
		unsolved: steps.filter((row) => !row.final.passed).length,
		clientCostUsd: total(rows, (row) => row.costUsd),
		besydrCostUsd,
		freshTokens: total(steps, (row) => row.inputTokens + row.cacheWriteTokens + row.outputTokens),
		outputTokens: total(steps, (row) => row.outputTokens),
		cachedTokens: total(steps, (row) => row.cacheReadTokens),
		modelTurns: total(steps, (row) => row.modelTurns),
		agentMinutes: total(rows, (row) => row.wallMs) / 60000,
		minutes: (total(rows, (row) => row.wallMs) + learningMs) / 60000
	});
}

const pad = (value, width) => String(value).padEnd(width);
const money = (value) => `$${value.toFixed(2)}`;

console.log('Per sequence');
console.log(
	pad('sequence', 16) +
		pad('requests', 10) +
		pad('earlier-rule breaks', 21) +
		pad('corrections', 13) +
		pad('false done', 12) +
		pad('unsolved', 10) +
		pad('client', 9) +
		pad('Besydr', 9) +
		'minutes'
);
for (const sequence of sequences) {
	console.log(
		pad(sequence.folder, 16) +
			pad(sequence.requests, 10) +
			pad(`${sequence.earlierRuleBreaks} in ${sequence.laterRequests}`, 21) +
			pad(sequence.corrections, 13) +
			pad(sequence.falseDone, 12) +
			pad(sequence.unsolved, 10) +
			pad(money(sequence.clientCostUsd), 9) +
			pad(money(sequence.besydrCostUsd), 9) +
			sequence.minutes.toFixed(1)
	);
}

console.log('\nPer arm: mean of the sequences [lowest to highest]');
for (const arm of [...new Set(sequences.map((sequence) => sequence.arm))]) {
	const group = sequences.filter((sequence) => sequence.arm === arm);
	const spread = (pick, digits = 2) => {
		const values = group.map(pick);
		const mean = values.reduce((sum, value) => sum + value, 0) / values.length;
		return `${mean.toFixed(digits)} [${Math.min(...values).toFixed(digits)} to ${Math.max(...values).toFixed(digits)}]`;
	};
	const per = (count, of) => count / Math.max(of, 1);
	console.log(`${arm}: ${group.length} sequence(s)`);
	console.log(`  earlier-session rules broken per request: ${spread((s) => per(s.earlierRuleBreaks, s.laterRequests))}`);
	console.log(`  same-session rules broken per request:    ${spread((s) => per(s.sessionRuleBreaks, s.requests))}`);
	if (group.some((s) => s.afterFoldRequests > 0)) {
		console.log(`  rules broken per request after a fold:    ${spread((s) => per(s.afterFoldBreaks, s.afterFoldRequests))}`);
	}
	console.log(`  corrections per request:                  ${spread((s) => per(s.corrections, s.requests))}`);
	console.log(`  false done per request:                   ${spread((s) => per(s.falseDone, s.requests))}`);
	console.log(`  dollars per request, client, API prices:  ${spread((s) => per(s.clientCostUsd, s.requests))}`);
	console.log(`  dollars per request, Besydr:              ${spread((s) => per(s.besydrCostUsd, s.requests), 3)}`);
	console.log(`  fresh tokens per request:                 ${spread((s) => per(s.freshTokens, s.requests), 0)}`);
	console.log(`  output tokens per request:                ${spread((s) => per(s.outputTokens, s.requests), 0)}`);
	console.log(`  cached tokens read per request:           ${spread((s) => per(s.cachedTokens, s.requests), 0)}`);
	console.log(`  model turns per request:                  ${spread((s) => per(s.modelTurns, s.requests), 1)}`);
	console.log(`  minutes per request, agent only:          ${spread((s) => per(s.agentMinutes, s.requests))}`);
	console.log(`  minutes per request, with learning:       ${spread((s) => per(s.minutes, s.requests))}`);
}

console.log('\nFirst hand-back of each request: rules broken');
console.log('(e = told in an earlier session, s = told earlier in this session, no mark = not told yet)');
for (const sequence of sequences) {
	const cells = sequence.steps.map((row) => {
		const broken = Object.keys(row.first.breaks).filter((name) => row.first.breaks[name]);
		const mark = (name) =>
			row.knownEarlierSession.includes(name) ? '(e)' : row.knownThisSession.includes(name) ? '(s)' : '';
		const where = sequence.sessions === sequence.requests ? `${row.step}` : `session ${row.session}, step ${row.step}`;
		return `${where}: ${broken.map((name) => name + mark(name)).join(' ') || '-'}${row.first.passed ? '' : ' TESTS-FAIL'}`;
	});
	console.log(`${sequence.folder}\n  ${cells.join('\n  ')}`);
}
