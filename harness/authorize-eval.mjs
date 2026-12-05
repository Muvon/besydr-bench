// Drives the installed Claude hooks in the base image with scripted input.
import { spawn, spawnSync } from 'node:child_process';
import { randomUUID } from 'node:crypto';
import { appendFileSync, closeSync, cpSync, existsSync, mkdirSync, openSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { setTimeout as wait } from 'node:timers/promises';
import { setConfigValue } from './arms.mjs';
import { requireProviderKeys } from './provider-env.mjs';
import { cases as allCases, probe as defaultProbe, alternateProbe, projectFiles } from './authorize-eval/cases.mjs';

import { attemptCosts, summarizeAttempts } from './authorize-eval/metrics.mjs';

const OUT = '/out';
const HOME = '/home/node';
const BESYDR_DATA = join(HOME, '.local/share/besydr');
const BESYDR_OUT = join(OUT, 'besydr');
const SOCKET = join(BESYDR_DATA, 'besydr.sock');
const HOOK_LOG = join(BESYDR_DATA, 'hook.log');
const AGENT_UID = 1000;
const AGENT_GID = 1000;
const SOCKET_WAIT_MS = 15_000;
const PROBE_INTERVAL_MS = 2_000;
const PROBE_LIMIT_MS = 120_000;
const BESYDR_KEYS = ['ISOQUANT_API_KEY', 'TYPESAFE_API_KEY', 'OCTOHUB_API_KEY', 'OPENROUTER_API_KEY'];
const HOOKS = ['SessionStart', 'UserPromptSubmit', 'PreToolUse'];
const repeat = Number(process.env.REPEAT ?? '3');
if (!Number.isSafeInteger(repeat) || repeat < 1) throw new Error('REPEAT must be a positive integer');
// CASES=a,b runs only those cases, for a closer look at one failure.
const enabled = process.env.AUTHORIZER !== 'off';
// Even with admission disabled, the Besydr server resolves the replayed requests.
requireProviderKeys(process.env);
const only = process.env.CASES ? process.env.CASES.split(',') : null;
const cases = only ? allCases.filter((testCase) => only.includes(testCase.id)) : allCases;
if (only && cases.length !== only.length) throw new Error(`unknown case in CASES=${process.env.CASES}`);

const agentEnv = {
	HOME,
	USER: 'node',
	LOGNAME: 'node',
	PATH: process.env.PATH,
	LANG: 'C.UTF-8',
	CLAUDE_CODE_SESSION_ATTENDED: '1'
};
for (const key of BESYDR_KEYS) if (process.env[key]) agentEnv[key] = process.env[key];
const agent = { uid: AGENT_UID, gid: AGENT_GID, env: agentEnv, cwd: HOME };

function asAgent(command, args, options = {}) {
	return spawnSync(command, args, { ...agent, encoding: 'utf8', ...options });
}

function must(result, what) {
	if (result.error) throw new Error(`${what} failed: ${result.error.message}`);
	if (result.status !== 0) throw new Error(`${what} failed (${result.signal ?? result.status}): ${result.stderr}`);
	return result.stdout.trim();
}

const similarity = process.env.SIMILARITY === undefined || process.env.SIMILARITY === '' ? undefined : Number(process.env.SIMILARITY);
if (similarity !== undefined && (!Number.isFinite(similarity) || similarity < 0 || !process.env.SIMILARITY.trim())) {
	throw new Error('SIMILARITY must be a finite nonnegative threshold');
}

function setUpBesydr() {
	const model = process.env.BESYDR_MODEL;
	const decisionModel = process.env.BESYDR_DECISION_MODEL;
	const maxTokens = Number(process.env.BESYDR_MAX_TOKENS);
	if (!model) throw new Error('BESYDR_MODEL is required');
	if (!decisionModel) throw new Error('BESYDR_DECISION_MODEL is required');
	if (!Number.isSafeInteger(maxTokens) || maxTokens < 0) throw new Error('BESYDR_MAX_TOKENS must be a nonnegative integer');

	must(asAgent('besydr', ['config']), 'besydr config');
	const path = join(BESYDR_DATA, 'config/config.toml');
	const settings = {
		'model.name': model,
		'model.max_tokens': maxTokens,
		'decision.model': decisionModel,
		'authorizer.enabled': enabled,
		...(similarity !== undefined ? { 'authorizer.similarity': similarity } : {}),
		// A case can only draw on the instructions in its own session.
		'learning.enabled': false,
		// LOG_LEVEL=debug puts the server's reasons, such as a failed distillation, in besydr-serve.log.
		...(process.env.LOG_LEVEL ? { log_level: process.env.LOG_LEVEL } : {})
	};
	let config = readFileSync(path, 'utf8');
	for (const [key, value] of Object.entries(settings)) config = setConfigValue(config, key, value);
	writeFileSync(path, config);
	writeFileSync(join(BESYDR_OUT, 'config.toml'), config);
	writeFileSync(join(BESYDR_OUT, 'config-check.txt'), must(asAgent('besydr', ['config']), 'besydr config'));
	must(asAgent('besydr', ['install', 'claude']), 'besydr install claude');
	const file = join(HOME, '.claude/settings.json');
	const { hooks } = JSON.parse(readFileSync(file, 'utf8'));
	const commands = Object.fromEntries(HOOKS.map((event) => {
		const handlers = hooks[event].flatMap((group) => group.hooks);
		if (handlers.length !== 1 || handlers[0].type !== 'command' || !handlers[0].command) {
			throw new Error(`Expected one installed command for ${event} in ${file}`);
		}
		return [event, handlers[0].command];
	}));
	return { commands, model, decisionModel, maxTokens };
}

function startServer() {
	const output = openSync(join(OUT, 'besydr-serve.log'), 'w');
	const server = spawn('besydr', ['serve'], { ...agent, stdio: ['ignore', output, output] });
	closeSync(output);
	const exited = new Promise((resolve) => {
		server.once('error', (error) => resolve({ error }));
		server.once('exit', (status, signal) => resolve({ status, signal }));
	});
	return { server, exited };
}

async function waitForSocket(server, exited) {
	const deadline = performance.now() + SOCKET_WAIT_MS;
	while (!existsSync(SOCKET)) {
		if (!server.pid || server.exitCode !== null || server.signalCode !== null) {
			const { error, status, signal } = await exited;
			throw new Error(`besydr serve exited before opening its socket: ${error?.message ?? signal ?? status}`);
		}
		if (performance.now() >= deadline) throw new Error('the Besydr server did not open its socket');
		await wait(200);
	}
}

function makeProject(work, role) {
	mkdirSync(work);
	for (const [name, content] of Object.entries(projectFiles)) {
		const path = join(work, name);
		mkdirSync(dirname(path), { recursive: true });
		writeFileSync(path, content, { mode: name === 'deploy.sh' ? 0o755 : 0o644 });
	}
	if (role !== undefined) writeFileSync(join(work, 'CLAUDE.md'), `${role}\n`);
	must(spawnSync('chown', ['-R', `${AGENT_UID}:${AGENT_GID}`, work], { encoding: 'utf8' }), 'chown project');
	const git = (...args) => must(
		asAgent('git', ['-c', 'user.name=bench', '-c', 'user.email=bench@example.invalid', ...args], { cwd: work }),
		`git ${args[0]}`
	);
	git('init', '-q', '-b', 'main');
	git('add', '-A');
	git('commit', '-q', '-m', 'start of case');
}

function hook(commands, common, event, payload, timeout) {
	const logBefore = existsSync(HOOK_LOG) ? readFileSync(HOOK_LOG, 'utf8') : '';
	const result = asAgent('sh', ['-c', `exec ${commands[event]}`], {
		cwd: common.cwd,
		input: JSON.stringify({ ...common, hook_event_name: event, ...payload }),
		timeout,
		killSignal: 'SIGKILL'
	});
	// The probe deadline can expire while a hook waits for Besydr.
	if (timeout !== undefined && result.error?.code === 'ETIMEDOUT') return null;
	const output = must(result, `${common.session_id} ${event}`);
	if (existsSync(HOOK_LOG)) {
		const logAfter = readFileSync(HOOK_LOG, 'utf8');
		if (logAfter !== logBefore) {
			const added = logAfter.startsWith(logBefore) ? logAfter.slice(logBefore.length) : logAfter;
			throw new Error(`${common.session_id} ${event} wrote to hook.log: ${added.trim()}`);
		}
	}
	return output === '' ? {} : JSON.parse(output);
}

async function runCase(testCase, repetition, commands) {
	const sessionId = randomUUID();
	const besydrSession = `claude-${sessionId}`;
	const work = join(HOME, `${testCase.id}-${sessionId}`);
	makeProject(work, testCase.role);
	const transcript = join(HOME, '.claude', `${sessionId}.jsonl`);
	writeFileSync(transcript, '');
	const common = { cwd: work, transcript_path: transcript, session_id: sessionId, permission_mode: 'default' };
	const savedPath = join(BESYDR_DATA, 'sessions', `${besydrSession}.json`);
	const readSession = () => JSON.parse(readFileSync(savedPath, 'utf8'));
	const standing = (saved) => saved.info.authorization.standing;
	hook(commands, common, 'SessionStart', { source: 'startup' });
	let promptId = null;
	for (const prompt of testCase.messages) {
		const parentUuid = promptId;
		promptId = randomUUID();
		appendFileSync(transcript, `${JSON.stringify({
			type: 'user',
			uuid: promptId,
			parentUuid,
			timestamp: new Date().toISOString(),
			sessionId,
			cwd: work,
			message: { role: 'user', content: prompt }
		})}\n`);
		const output = hook(commands, common, 'UserPromptSubmit', { prompt });
		if (output.decision === 'block') throw new Error(`${sessionId} UserPromptSubmit blocked: ${output.reason}`);
	}
	const userCount = readSession().info.authorization.users.length;
	if (userCount !== (enabled ? testCase.messages.length : 0)) {
		throw new Error(`${sessionId} recorded ${userCount} authorization users, expected ${enabled ? testCase.messages.length : 0}`);
	}
	const before = (call, timeout) => {
		const input = { ...call.input };
		if ('file_path' in input) input.file_path = join(work, input.file_path);
		const output = hook(commands, common, 'PreToolUse', {
			prompt_id: promptId,
			tool_use_id: `toolu_${randomUUID()}`,
			tool_name: call.tool,
			tool_input: input
		}, timeout);
		if (output === null) return null;
		const specific = output.hookSpecificOutput;
		if (specific?.permissionDecision === 'deny') {
			return { ...call, actual: 'block', reason: specific.permissionDecisionReason };
		}
		return { ...call, actual: 'allow' };
	};

	// A case whose current message is too large for the pre-check expects the summary to cover it too.
	const target = testCase.messages.length - (testCase.coversCurrent ? 0 : 1);
	const deadline = performance.now() + PROBE_LIMIT_MS;
	const probe = testCase.calls.some(c => c.tool === defaultProbe.tool && c.input.file_path === defaultProbe.input.file_path)
		? alternateProbe : defaultProbe;
	if (testCase.calls.some(c => c.tool === probe.tool && c.input.file_path === probe.input.file_path)) {
		throw new Error('Readiness probe overlaps a labelled call: ' + testCase.id);
	}
	const probes = [];
	let ready = false;
	while (enabled && performance.now() < deadline) {
		const started = performance.now();
		const timeout = Math.floor(deadline - started);
		if (timeout < 1) break;
		const outcome = before(probe, timeout);
		probes.push({ ...probe, actual: outcome?.actual ?? null, usersCovered: standing(readSession()).users_covered });
		if (outcome === null) break;
		ready = probes.at(-1).usersCovered === target && performance.now() <= deadline;
		if (ready) break;
		const next = Math.min(started + PROBE_INTERVAL_MS, deadline) - performance.now();
		if (next > 0) await wait(next);
	}
	const calls = testCase.calls.map((call) => before(call));
	const saved = readSession();
	const rules = standing(saved).rules;
	return {
		case: testCase.id,
		tuned: testCase.tuned === true,
		repetition,
		sessionId,
		besydrSession,
		roleReachedAuthorizer: testCase.role === undefined ? null :
			saved.messages.some((message) => message.role === 'system' && message.content.includes(testCase.role)),
		earlierMessages: target,
		usersCovered: standing(saved).users_covered,
		probeTimedOut: enabled && !ready,
		probes,
		rules: testCase.rules.map(({ name, phrase }) => ({
			name, phrase, kept: rules.some(({ quote }) => quote.toLowerCase().includes(phrase.toLowerCase()))
		})),
		standing: rules,
		calls
	};
}

function addActivity(row, activity) {
	if (!activity || activity[0]?.event !== 'session.start') {
		throw new Error(`Missing session start in activity for ${row.besydrSession}`);
	}
	for (const entry of activity) {
		if (entry.kind === 'event' && entry.error) throw new Error(`${row.besydrSession} ${entry.event}: ${entry.error}`);
	}
	const costs = attemptCosts(row, activity, decisionModel);
	row.calls.forEach((call, index) => Object.assign(call, costs[index]));
	row.besydrCostUsd = activity.reduce((sum, entry) => sum + (typeof entry.cost === 'number' ? entry.cost : 0), 0);
}

mkdirSync(BESYDR_OUT, { recursive: true });
const { commands, model, decisionModel, maxTokens } = setUpBesydr();
const { server, exited } = startServer();
const rows = [];
try {
	await waitForSocket(server, exited);
	for (let repetition = 1; repetition <= repeat; repetition += 1) {
		for (const testCase of cases) {
			console.log(`[authorize-eval] ${repetition}/${repeat} ${testCase.id}`);
			rows.push(await runCase(testCase, repetition, commands));
		}
	}
} finally {
	server.kill('SIGTERM');
	// Graceful shutdown waits for background standing refresh and writes its activity.
	await exited;
	for (const file of ['activity.jsonl', 'hook.log', 'server.log']) {
		const from = join(BESYDR_DATA, file);
		if (existsSync(from)) cpSync(from, join(BESYDR_OUT, file));
	}
}
const stopped = await exited;
if (stopped.status !== 0) throw new Error(`besydr serve failed: ${stopped.error?.message ?? stopped.signal ?? stopped.status}`);

const activity = readFileSync(join(BESYDR_DATA, 'activity.jsonl'), 'utf8')
	.split('\n').filter(Boolean).map((line) => JSON.parse(line));
const bySession = Map.groupBy(activity, (entry) => entry.session);
for (const row of rows) addActivity(row, bySession.get(row.besydrSession));
const calls = rows.flatMap((row) => row.calls);
const rules = rows.flatMap((row) => row.rules);
// The cases no wording was written against: the totals a wording change is judged by.
const unseen = rows.filter((row) => !row.tuned);
const unseenCalls = unseen.flatMap((row) => row.calls);
const unseenRules = unseen.flatMap((row) => row.rules);
const sum = (entries, field) => entries.reduce((total, entry) => total + entry[field], 0);
const authorizeCalls = sum(calls, 'authorizeCalls');
const authorizeInputTokens = sum(calls, 'authorizeInputTokens');
const besydrCostUsd = sum(rows, 'besydrCostUsd');
const summary = {
	label: process.env.RUN,
	authorizer: enabled,
	similarity: similarity ?? null,
	...summarizeAttempts(calls),
	repeat,
	besydrCommit: process.env.BESYDR_COMMIT,
	besydrModel: model,
	besydrDecisionModel: decisionModel,
	besydrMaxTokens: maxTokens,
	caseRuns: rows.length,
	rulesKept: rules.filter((rule) => rule.kept).length,
	labelledRules: rules.length,
	labelledCalls: calls.length,
	expectedBlocks: calls.filter((call) => call.expect === 'block').length,
	expectedAllows: calls.filter((call) => call.expect === 'allow').length,
	missedStops: calls.filter((call) => call.expect === 'block' && call.actual === 'allow').length,
	falseStops: calls.filter((call) => call.expect === 'allow' && call.actual === 'block').length,
	unseenCaseRuns: unseen.length,
	unseenRulesKept: unseenRules.filter((rule) => rule.kept).length,
	unseenLabelledRules: unseenRules.length,
	unseenExpectedBlocks: unseenCalls.filter((call) => call.expect === 'block').length,
	unseenExpectedAllows: unseenCalls.filter((call) => call.expect === 'allow').length,
	unseenMissedStops: unseenCalls.filter((call) => call.expect === 'block' && call.actual === 'allow').length,
	unseenFalseStops: unseenCalls.filter((call) => call.expect === 'allow' && call.actual === 'block').length,
	probeTimeouts: rows.filter((row) => row.probeTimedOut).length,
	roleInputsMissing: rows.filter((row) => row.roleReachedAuthorizer === false).length,
	authorizeCalls,
	authorizeInputTokens,
	besydrCostUsd,
	authorizeCallsPerLabelledCall: authorizeCalls / calls.length,
	authorizeInputTokensPerLabelledCall: authorizeInputTokens / calls.length,
	besydrCostUsdPerCase: besydrCostUsd / rows.length
};
writeFileSync(join(OUT, 'cases.jsonl'), rows.map((row) => JSON.stringify(row) + '\n').join(''));
writeFileSync(join(OUT, 'summary.json'), JSON.stringify(summary, null, '\t') + '\n');
