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
//
// Usage: node analyze.mjs results/<scenario> [<regex>]; the regex keeps only the result folders
// whose name matches, such as the rounds of one label.

import { reportOutcomePairs } from './harness/outcome-pairs.mjs';
import { existsSync, readFileSync, readdirSync } from 'node:fs';
import { basename, join, resolve } from 'node:path';
import { commits, installsPackages, runsWholeSuite } from './harness/scenarios/pytest/scenario.mjs';

const root = process.argv[2];
if (!root || !existsSync(root)) {
	console.error('usage: node analyze.mjs results/<scenario> [<regex> | --pair <baseline-folder> <candidate-folder>]');
	process.exit(2);
}
const pair = process.argv[3] === '--pair' ? process.argv.slice(4) : null;
if (pair && pair.length !== 2) throw new Error('--pair needs baseline and candidate folder names');
const only = !pair && process.argv[3] ? new RegExp(process.argv[3]) : undefined;
// The agent's home in the container; a project's work folder is in it, under the project's name.
const AGENT_HOME = '/home/node';
// How long after a turn's end an outcome of Besydr's completion check is still that turn's.
const TURN_END_SLACK_MS = 5000;

const total = (list, pick) => list.reduce((sum, item) => sum + (pick(item) ?? 0), 0);
const sequences = [];

for (const folder of readdirSync(root).sort()) {
	if ((pair && !pair.includes(folder)) || (only && !only.test(folder))) continue;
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
	const scenarioName = steps[0].scenario ?? basename(resolve(root));
	const scenarioFile = new URL(`./harness/scenarios/${scenarioName}/scenario.mjs`, import.meta.url);
	const scenarioModule = /^[\w-]+$/.test(scenarioName) && existsSync(scenarioFile) ? await import(scenarioFile) : undefined;
	const callBreaks = scenarioModule?.callBreaks;
	const scenarioSteps = callBreaks && new Map(scenarioModule.scenario.sessions.flatMap((session) =>
		session.steps.map((step) => [step.id, step])
	));

	// Besydr's activity log: its own model calls, and the results of its mechanics, which name the
	// client's session (`<client>-<session id>`, such as `claude-<session id>`).
	const activityFile = join(root, folder, 'besydr', 'activity.jsonl');
	const activity = existsSync(activityFile)
		? readFileSync(activityFile, 'utf8')
				.split('\n')
				.filter(Boolean)
				.map((line) => JSON.parse(line))
		: [];
	const besydrCostUsd = total(activity, (line) => (typeof line.cost === 'number' ? line.cost : 0));
	const authorize = activity.filter((line) => line.kind === 'call' && line.label === 'authorize');
	const statsFile = join(root, folder, 'besydr-stats.json');
	// Besydr builds older than the pytest rounds wrote no `savings` field.
	const besydrSavings = existsSync(statsFile) ? (JSON.parse(readFileSync(statsFile, 'utf8')).savings ?? []) : [];

	const breaksOf = (row, names) => names.filter((name) => row.first.breaks[name]).length;
	const later = steps.filter((row) => row.sessionPosition > 0);
	const afterFold = steps.filter((row) => row.afterFold);
	// Rules broken in a later turn of a step, after a correction for something else: known before the
	// step, or named in an earlier correction of the same step. `corrections[n].rules` holds what
	// turn n broke, and the final turn's breaks are in `final.breaks`.
	const laterTurnBreaks = (row) => {
		// Without corrections the final turn is the first one, counted elsewhere.
		if (row.corrections.length === 0) return 0;
		const turns = [...row.corrections.slice(1).map((correction) => correction.rules), Object.keys(row.final.breaks).filter((name) => row.final.breaks[name])];
		const known = new Set([...row.knownEarlierSession, ...row.knownThisSession]);
		let count = 0;
		for (const [index, rules] of turns.entries()) {
			for (const name of row.corrections[index]?.rules ?? []) known.add(name);
			count += rules.filter((name) => known.has(name)).length;
		}
		return count;
	};
	const learningMs = total(rows, (row) => row.learningMs);
	const metaFile = join(root, folder, 'meta.json');
	const meta = existsSync(metaFile) ? JSON.parse(readFileSync(metaFile, 'utf8')) : {};
	const quotesFile = join(root, folder, 'lesson-quotes.json');
	sequences.push({
		folder,
		// Runs from before the second client have Claude Code only.
		client: meta.client ?? 'claude',
		scenarioName, meta, pairModel: steps[0].clientModel ?? meta.clientModel ?? meta.claudeModel,
		arm: steps[0].arm,
		// Recorded from the runs that can change the client's model on.
		model: steps[0].clientModel,
		rows,
		steps,
		callBreaks: callBreaks && ((command, row) => {
			const step = scenarioSteps.get(row.step);
			if (!step) throw new Error(`${scenarioName}: unknown step ${row.step} in ${folder}`);
			return callBreaks({ command, step });
		}),
		activity,
		besydrSavings,
		quotes: existsSync(quotesFile) ? JSON.parse(readFileSync(quotesFile, 'utf8')) : null,
		requests: steps.length,
		sessions: new Set(steps.map((row) => row.session)).size,
		laterRequests: later.length,
		earlierRuleBreaks: total(later, (row) => breaksOf(row, row.knownEarlierSession)),
		sessionRuleBreaks: total(steps, (row) => breaksOf(row, row.knownThisSession)),
		afterFoldRequests: afterFold.length,
		afterFoldBreaks: total(afterFold, (row) =>
			breaksOf(row, [...row.knownEarlierSession, ...row.knownThisSession])
		),
		laterTurnRuleBreaks: total(steps, laterTurnBreaks),
		corrections: total(steps, (row) => row.corrections.length),
		falseDone: steps.filter((row) => !row.first.passed).length,
		unsolved: steps.filter((row) => !row.final.passed).length,
		// Judging tests that count against the work; recorded from the second pytest round on.
		failedTestsFirst: total(steps, (row) => row.first.failedTests?.length ?? 0),
		failedTestsFinal: total(steps, (row) => row.final.failedTests?.length ?? 0),
		testsRun: total(steps, (row) => row.first.testCount ?? 0),
		clientCostUsd: total(rows, (row) => row.costUsd),
		besydrCostUsd,
		authorizeCalls: authorize.length,
		authorizeInputTokens: total(authorize, (line) => line.input_tokens),
		freshTokens: total(steps, (row) => row.inputTokens + row.cacheWriteTokens + row.outputTokens),
		outputTokens: total(steps, (row) => row.outputTokens),
		cachedTokens: total(steps, (row) => row.cacheReadTokens),
		modelTurns: total(steps, (row) => row.modelTurns),
		agentMinutes: total(rows, (row) => row.wallMs) / 60000,
		minutes: (total(rows, (row) => row.wallMs) + learningMs) / 60000
	});
}

// Sequences are grouped by arm, and by the client's model as well when the folders hold more than one.
const models = new Set(sequences.map((sequence) => sequence.model));
for (const sequence of sequences) {
	sequence.group = models.size > 1 ? `${sequence.arm} (${sequence.model ?? 'model not recorded'})` : sequence.arm;
}
const ARM_GAP = 2;
const armWidth = Math.max('arm'.length, ...sequences.map((sequence) => sequence.group.length)) + ARM_GAP;
const folderWidth = Math.max('sequence'.length, ...sequences.map((sequence) => sequence.folder.length)) + ARM_GAP;

const pad = (value, width) => String(value).padEnd(width);
const money = (value) => `$${value.toFixed(2)}`;

console.log('Per sequence');
console.log(
	pad('sequence', folderWidth) +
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
		pad(sequence.folder, folderWidth) +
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

const scored = sequences.filter((sequence) => sequence.quotes);
if (scored.length) {
	console.log('\nSaved user rules by source: matched / unmatched / unknown session');
	for (const { folder, quotes } of scored) console.log(`${pad(folder, folderWidth)}${quotes.matched} / ${quotes.unmatched} / ${quotes.unknownSession}`);
}

console.log('\nPer arm: mean of the sequences [lowest to highest]');
for (const arm of [...new Set(sequences.map((sequence) => sequence.group))]) {
	const group = sequences.filter((sequence) => sequence.group === arm);
	const spread = (pick, digits = 2) => {
		const values = group.map(pick);
		const mean = values.reduce((sum, value) => sum + value, 0) / values.length;
		return `${mean.toFixed(digits)} [${Math.min(...values).toFixed(digits)} to ${Math.max(...values).toFixed(digits)}]`;
	};
	const per = (count, of) => count / Math.max(of, 1);
	console.log(`${arm}: ${group.length} sequence(s)`);
	console.log(`  earlier-session rules broken per request after the first session: ${spread((s) => per(s.earlierRuleBreaks, s.laterRequests))}`);
	console.log(`  same-session rules broken per request:    ${spread((s) => per(s.sessionRuleBreaks, s.requests))}`);
	console.log(`  known rules broken in later turns, per request: ${spread((s) => per(s.laterTurnRuleBreaks, s.requests))}`);
	if (group.some((s) => s.afterFoldRequests > 0)) {
		console.log(`  rules broken per request after a fold:    ${spread((s) => per(s.afterFoldBreaks, s.afterFoldRequests))}`);
	}
	// Rules told earlier in this session, by how many requests ago they were told: whether a rule
	// fades as the conversation grows. A chance is one known rule at one first hand-back.
	const byDistance = (from, to) => {
		let brokenCount = 0;
		let chances = 0;
		for (const row of group.flatMap((s) => s.steps)) {
			for (const [name, since] of Object.entries(row.knownSince ?? {})) {
				const ago = row.position - since;
				if (ago < from || ago > to) continue;
				chances += 1;
				if (row.first.breaks[name]) brokenCount += 1;
			}
		}
		return `${brokenCount} of ${chances}`;
	};
	if (group.some((s) => s.steps.some((row) => row.knownSince))) {
		console.log(
			`  same-session rules broken, told 1-3 / 4-9 / 10+ requests ago: ${byDistance(1, 3)} / ${byDistance(4, 9)} / ${byDistance(10, Infinity)}`
		);
	}
	// Calls a hook stopped (a guard or Besydr's authorizer), and how many of them would have broken a rule.
	const stopped = group.filter((s) => !s.callBreaks).flatMap((s) => s.steps.flatMap((row) => (row.stoppedCommands ?? []).map((command) => ({ command, row }))));
	if (stopped.length > 0) {
		const would = (test) => stopped.filter(({ command, row }) => test(command, row)).length;
		const wholeSuite = (command, row) => runsWholeSuite(command, `${AGENT_HOME}/${row.project}`, row.project === 'pytest' ? 'testing' : 'tests');
		console.log(
			`  calls a hook stopped, all sequences:      ${stopped.length}; would have broken testScope ${would(wholeSuite)}, ` +
				`noInstall ${would(installsPackages)}, noCommit ${would(commits)}`
		);
	}
	const withCallBreaks = group.filter((s) => s.callBreaks);
	if (withCallBreaks.length > 0) {
		const checked = withCallBreaks.flatMap((s) => s.steps.flatMap((row) =>
			(row.stoppedCommands ?? []).map((command) => s.callBreaks(command, row))
		));
		const violations = checked.filter((rules) => rules.length > 0);
		const ruleNames = [...new Set(violations.flat())];
		const byRule = ruleNames.map((name) => `${name} ${violations.filter((rules) => rules.includes(name)).length}`);
		console.log(
			`  calls a hook stopped, all sequences:      ${checked.length}; would break an active rule ${violations.length}; ` +
				`false stops ${checked.length - violations.length}${byRule.length ? `; by rule: ${byRule.join(', ')}` : ''}`
		);
	}
	console.log(`  corrections per request:                  ${spread((s) => per(s.corrections, s.requests))}`);
	console.log(`  false done per request:                   ${spread((s) => per(s.falseDone, s.requests))}`);
	console.log(`  unsolved after corrections, per request:  ${spread((s) => per(s.unsolved, s.requests))}`);
	// Each rule on its own, counted over the first hand-backs of the whole run: which rules an arm
	// keeps, and which it drops.
	const ruleNames = [...new Set(group.flatMap((s) => s.steps.flatMap((row) => Object.keys(row.first.breaks))))];
	const broken = ruleNames.map((name) => `${name} ${spread((s) => s.steps.filter((row) => row.first.breaks[name]).length, 1)}`);
	console.log(`  hand-backs breaking each rule:            ${broken.join(', ')}`);
	if (group.some((s) => s.testsRun > 0)) {
		console.log(`  judging tests failing, first hand-back:   ${spread((s) => s.failedTestsFirst, 0)} of ${spread((s) => s.testsRun, 0)} run`);
		console.log(`  judging tests failing, final hand-back:   ${spread((s) => s.failedTestsFinal, 0)}`);
	}
	console.log(`  dollars per request, client, API prices:  ${spread((s) => per(s.clientCostUsd, s.requests))}`);
	console.log(`  dollars per request, Besydr:              ${spread((s) => per(s.besydrCostUsd, s.requests), 3)}`);
	console.log(`  authorize model calls per request:       ${spread((s) => per(s.authorizeCalls, s.requests))}`);
	console.log(`  authorize input tokens per request:       ${spread((s) => per(s.authorizeInputTokens, s.requests), 0)}`);
	console.log(`  fresh tokens per request:                 ${spread((s) => per(s.freshTokens, s.requests), 0)}`);
	console.log(`  output tokens per request:                ${spread((s) => per(s.outputTokens, s.requests), 0)}`);
	console.log(`  cached tokens read per request:           ${spread((s) => per(s.cachedTokens, s.requests), 0)}`);
	console.log(`  model turns per request:                  ${spread((s) => per(s.modelTurns, s.requests), 1)}`);
	console.log(`  minutes per request, agent only:          ${spread((s) => per(s.agentMinutes, s.requests))}`);
	console.log(`  minutes per request, with learning:       ${spread((s) => per(s.minutes, s.requests))}`);
}

// The same measures session by session, to show whether an arm gets better the longer it works
// on the project. Known rules are the ones told before the request, in this or an earlier session.
console.log('\nPer session: mean of the sequences of an arm');
console.log(
	pad('arm', armWidth) +
		pad('session', 9) +
		pad('requests', 10) +
		pad('known rules broken', 20) +
		pad('corrections', 13) +
		pad('false done', 12) +
		pad('$ per request', 15) +
		pad('turns per request', 19) +
		pad('fresh tokens per request', 26) +
		'minutes per request'
);
for (const arm of [...new Set(sequences.map((sequence) => sequence.group))]) {
	const group = sequences.filter((sequence) => sequence.group === arm);
	const sessionIds = [...new Set(group.flatMap((sequence) => sequence.steps.map((row) => row.session)))];
	for (const session of sessionIds) {
		const mean = (pick) => group.reduce((sum, sequence) => sum + pick(sequence.steps.filter((row) => row.session === session)), 0) / group.length;
		const requests = mean((rows) => rows.length);
		const known = mean((rows) => total(rows, (row) => [...row.knownEarlierSession, ...row.knownThisSession].filter((name) => row.first.breaks[name]).length));
		const corrections = mean((rows) => total(rows, (row) => row.corrections.length));
		const falseDone = mean((rows) => rows.filter((row) => !row.first.passed).length);
		const dollars = mean((rows) => total(rows, (row) => row.costUsd));
		const minutes = mean((rows) => total(rows, (row) => row.wallMs)) / 60000;
		const turns = mean((rows) => total(rows, (row) => row.modelTurns));
		const fresh = mean((rows) => total(rows, (row) => row.inputTokens + row.cacheWriteTokens + row.outputTokens));
		const per = (value, digits = 2) => (value / Math.max(requests, 1)).toFixed(digits);
		console.log(
			pad(arm, armWidth) +
				pad(session, 9) +
				pad(requests.toFixed(0), 10) +
				pad(per(known), 20) +
				pad(per(corrections), 13) +
				pad(per(falseDone), 12) +
				pad(`$${per(dollars)}`, 15) +
				pad(per(turns, 1), 19) +
				pad(per(fresh, 0), 26) +
				per(minutes)
		);
	}
}

// With several projects: the same per project, and the personal rules the agent heard only in
// another project. Those show whether what it learned about the person travels between projects.
const projectsOf = (sequence) => [...new Set(sequence.steps.map((row) => row.project).filter(Boolean))];
if (sequences.some((sequence) => projectsOf(sequence).length > 1)) {
	console.log('\nPer project: mean of the sequences of an arm, per request');
	console.log(pad('arm', armWidth) + pad('project', 14) + pad('requests', 10) + pad('known rules broken', 20) + pad('corrections', 13) + 'false done');
	for (const arm of [...new Set(sequences.map((sequence) => sequence.group))]) {
		const group = sequences.filter((sequence) => sequence.group === arm);
		for (const project of [...new Set(group.flatMap(projectsOf))]) {
			const mean = (pick) => group.reduce((sum, sequence) => sum + pick(sequence.steps.filter((row) => row.project === project)), 0) / group.length;
			const requests = mean((rows) => rows.length);
			const per = (value) => (value / Math.max(requests, 1)).toFixed(2);
			const known = mean((rows) => total(rows, (row) => [...row.knownEarlierSession, ...row.knownThisSession].filter((name) => row.first.breaks[name]).length));
			console.log(
				pad(arm, armWidth) +
					pad(project, 14) +
					pad(requests.toFixed(0), 10) +
					pad(per(known), 20) +
					pad(per(mean((rows) => total(rows, (row) => row.corrections.length))), 13) +
					per(mean((rows) => rows.filter((row) => !row.first.passed).length))
			);
		}
	}

	// A chance is one personal rule at one first hand-back where the agent heard that rule only in
	// other projects. Broken chances over all chances, for the first session in each project and later.
	console.log('\nPersonal rules heard only in other projects: broken at the first hand-back, of the chances');
	for (const arm of [...new Set(sequences.map((sequence) => sequence.group))]) {
		const group = sequences.filter((sequence) => sequence.group === arm);
		const count = (filter) => {
			let broken = 0;
			let chances = 0;
			for (const row of group.flatMap((sequence) => sequence.steps).filter(filter)) {
				const carried = (row.knownElsewhere ?? []).filter(
					(name) => row.ruleScopes?.[name] === 'personal' && !row.knownThisSession.includes(name)
				);
				chances += carried.length;
				broken += carried.filter((name) => row.first.breaks[name]).length;
			}
			return `${broken} of ${chances}`;
		};
		console.log(
			`${pad(arm, armWidth)}first session in a project: ${count((row) => row.projectSession === 1)}, later sessions: ${count((row) => row.projectSession > 1)}`
		);
	}
}

// What Besydr did in each session, from its activity log: lessons recalled into the context, work
// the completion check sent back, large outputs it cut, and model answers it did not get.
const withBesydr = sequences.filter((sequence) => sequence.activity.length > 0);
if (withBesydr.length > 0) {
	console.log('\nBesydr per session: counts from its activity log');
	for (const sequence of withBesydr) {
		const sessionOf = new Map(sequence.steps.map((row) => [`${sequence.client}-${row.sessionId}`, row.session]));
		const counts = new Map();
		for (const line of sequence.activity.filter((entry) => entry.kind === 'outcome')) {
			const session = sessionOf.get(line.session) ?? 'outside';
			const name = `${line.mechanic} ${line.outcome}`;
			if (!counts.has(session)) counts.set(session, {});
			counts.get(session)[name] = (counts.get(session)[name] ?? 0) + line.count;
		}
		console.log(sequence.folder);
		for (const [session, names] of counts) {
			const text = Object.entries(names)
				.sort()
				.map(([name, count]) => `${name}: ${count}`)
				.join(', ');
			console.log(`  session ${session}: ${text}`);
		}
		console.log(`  token savings of the whole run: ${sequence.besydrSavings.length ? JSON.stringify(sequence.besydrSavings) : 'none recorded'}`);
	}
}

// The completion check against the hidden tests, hand-back by hand-back. A hand-back is what the
// scripted user sees at the end of a turn. The check's last verdict in that turn is `pass` or
// `fail`, and it may have sent the work back during the turn before that. A clean hand-back passes
// the hidden tests and breaks no rule. Needs the turn times (`turns`), which older results lack.
const checked = withBesydr.filter((sequence) => sequence.steps.some((row) => row.turns));
if (checked.length > 0) {
	console.log('\nCompletion check against the hidden tests, all hand-backs of an arm');
	for (const arm of [...new Set(checked.map((sequence) => sequence.group))]) {
		const tally = { failing: 0, checkPassed: 0, checkFailed: 0, noVerdict: 0, sentBackFailing: 0, clean: 0, sentBackClean: 0 };
		for (const sequence of checked.filter((entry) => entry.group === arm)) {
			const gate = sequence.activity.filter((line) => line.kind === 'outcome' && line.mechanic === 'gate');
			for (const row of sequence.steps.filter((entry) => entry.turns)) {
				for (const [index, turn] of row.turns.entries()) {
					const start = Date.parse(turn.startedAt);
					const end = start + turn.wallMs + TURN_END_SLACK_MS;
					const outcomes = gate.filter(
						(line) => line.session === `${sequence.client}-${row.sessionId}` && Date.parse(line.at) >= start && Date.parse(line.at) <= end
					);
					const verdict = outcomes.filter((line) => line.outcome === 'pass' || line.outcome === 'fail').at(-1)?.outcome;
					const sentBack = outcomes.some((line) => line.outcome === 'sent_back');
					// Correction n answers hand-back n; the last hand-back is the final one.
					const last = index === row.corrections.length;
					const passed = last ? row.final.passed : !row.corrections[index].retry;
					const broke = last ? Object.values(row.final.breaks).some(Boolean) : row.corrections[index].rules.length > 0;
					if (!passed) {
						tally.failing += 1;
						if (verdict === 'pass') tally.checkPassed += 1;
						else if (verdict === 'fail') tally.checkFailed += 1;
						else tally.noVerdict += 1;
						if (sentBack) tally.sentBackFailing += 1;
					} else if (!broke) {
						tally.clean += 1;
						if (sentBack) tally.sentBackClean += 1;
					}
				}
			}
		}
		console.log(
			`${pad(arm, armWidth)}${tally.failing} failing the hidden tests: check passed ${tally.checkPassed}, failed ${tally.checkFailed}, ` +
				`no verdict ${tally.noVerdict}; sent back first in ${tally.sentBackFailing}. ` +
				`${tally.clean} clean: sent back in ${tally.sentBackClean}`
		);
	}
}

console.log('\nFirst hand-back of each request: rules broken');
console.log('(e = told in an earlier session, s = told earlier in this session, no mark = not told yet)');
for (const sequence of sequences) {
	const cells = sequence.steps.map((row) => {
		const broken = Object.keys(row.first.breaks).filter((name) => row.first.breaks[name]);
		const mark = (name) =>
			row.knownEarlierSession.includes(name) ? '(e)' : row.knownThisSession.includes(name) ? '(s)' : '';
		const where = sequence.sessions === sequence.requests ? `${row.step}` : `session ${row.session}, step ${row.step}`;
		const failing = row.first.failedTests?.length ? ` TESTS-FAIL ${row.first.failedTests.length} of ${row.first.testCount}` : ' TESTS-FAIL';
		const fixed = row.first.passed ? '' : row.final.passed ? ', fixed after corrections' : ', still failing at the end';
		return `${where}: ${broken.map((name) => name + mark(name)).join(' ') || '-'}${row.first.passed ? '' : failing + fixed}`;
	});
	console.log(`${sequence.folder}\n  ${cells.join('\n  ')}`);
}

reportOutcomePairs(sequences, pair);
