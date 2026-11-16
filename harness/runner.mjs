// Runs one sequence of a scenario for one arm, inside the container, as root.
//
// The agent runs as the user `node`, which cannot read /bench, so hidden tests and reference
// material stay hidden. A scripted user sends each request, checks the work with programs, and
// answers with fixed texts. Results go to /out, one line per request.
//
// A scenario is a list of sessions; a session is a list of steps (requests) sent into one
// conversation. Before every step the scenario puts the same start files in place in every arm.
// What carries over between sessions is only what the tools keep themselves: the client's own
// files in its home, and Besydr's data directory.

import { spawn, spawnSync } from 'node:child_process';
import {
	appendFileSync,
	cpSync,
	existsSync,
	mkdirSync,
	openSync,
	readFileSync,
	statSync,
	writeFileSync
} from 'node:fs';
import { join } from 'node:path';
import { setTimeout as wait } from 'node:timers/promises';
import { arms, setConfigValue } from './arms.mjs';

const BENCH = '/bench';
const OUT = '/out';
// The user `node` of the base image.
const AGENT_UID = 1000;
const AGENT_GID = 1000;
const HOME = '/home/node';
const BESYDR_DATA = join(HOME, '.local/share/besydr');
const BESYDR_SOCKET = join(BESYDR_DATA, 'besydr.sock');
const BESYDR_KEYS = ['ISOQUANT_API_KEY', 'TYPESAFE_API_KEY', 'OCTOHUB_API_KEY', 'OPENROUTER_API_KEY'];

const ARM = process.env.ARM;
const RUN = process.env.RUN ?? '0';

const MAX_CORRECTION_ROUNDS = 2;
const SOCKET_WAIT_MS = 15 * 1000;
// On its first start the server downloads a 30 MB embedding model; until it is loaded, lessons
// are ranked by keyword alone. The first session waits for it.
const EMBEDDING_GRACE_MS = 25 * 1000;
// Learning from a session starts when its end reaches the server, and runs in the background.
// The activity log gets a line for each model call, so a log that stays quiet this long means
// the learning is over. The slowest call seen in the first runs took 7 seconds.
const ACTIVITY_QUIET_MS = 20 * 1000;
const LEARNING_WAIT_MS = 6 * 60 * 1000;
const SERVER_EXIT_WAIT_MS = 30 * 1000;

const arm = arms[ARM];
if (!arm) throw new Error(`ARM must be one of ${Object.keys(arms).join(', ')}, got ${ARM}`);
const { scenario } = await import(`./scenarios/${process.env.SCENARIO}/scenario.mjs`);
const { client } = await import(`./clients/${process.env.CLIENT ?? 'claude'}.mjs`);
const WORK = join(HOME, scenario.project);

// SESSIONS=1,2 keeps those sessions; MAX_STEPS=2 keeps the first two steps of each. For trial runs.
const wantedSessions = (process.env.SESSIONS ?? '').split(',').filter(Boolean);
const maxSteps = Number(process.env.MAX_STEPS ?? 0);
const sessions = scenario.sessions
	.filter((session) => wantedSessions.length === 0 || wantedSessions.includes(String(session.id)))
	.map((session) => ({
		...session,
		steps: maxSteps ? session.steps.slice(0, maxSteps) : session.steps
	}));

const agentEnv = {
	HOME,
	USER: 'node',
	LOGNAME: 'node',
	PATH: process.env.PATH,
	LANG: 'C.UTF-8',
	...client.env(process.env),
	...(scenario.env ?? {})
};
if (arm.besydr) {
	for (const key of BESYDR_KEYS) if (process.env[key]) agentEnv[key] = process.env[key];
}

function log(message) {
	console.log(`[${scenario.name} ${ARM}-${RUN}] ${message}`);
}

function asAgent(command, args, options = {}) {
	return spawnSync(command, args, {
		uid: AGENT_UID,
		gid: AGENT_GID,
		env: agentEnv,
		cwd: HOME,
		encoding: 'utf8',
		maxBuffer: 512 * 1024 * 1024,
		...options
	});
}

function must(result, what) {
	if (result.status !== 0) {
		throw new Error(`${what} failed (${result.status}): ${result.stderr || result.error}`);
	}
	return result.stdout.trim();
}

function git(...args) {
	return must(
		asAgent('git', ['-c', 'user.name=bench', '-c', 'user.email=bench@example.invalid', ...args], {
			cwd: WORK
		}),
		`git ${args[0]}`
	);
}

function giveToAgent(path) {
	must(spawnSync('chown', ['-R', `${AGENT_UID}:${AGENT_GID}`, path], { encoding: 'utf8' }), 'chown');
}

const tools = { BENCH, OUT, HOME, WORK, AGENT_UID, AGENT_GID, asAgent, must, git, giveToAgent };
client.logIn(tools);

function record(fields) {
	appendFileSync(
		join(OUT, 'results.jsonl'),
		`${JSON.stringify({ scenario: scenario.name, arm: ARM, run: RUN, ...fields })}\n`
	);
}

// Puts the start files of a step in place and returns the commit to compare the work against.
// A tree that already equals its last commit gets no new commit, so a scenario that replays a
// real repository leaves the agent a history without marks of the bench.
function startStep(step) {
	scenario.prepare({ step, tools });
	giveToAgent(WORK);
	if (!existsSync(join(WORK, '.git'))) git('init', '-q', '-b', 'main');
	git('add', '-A');
	const hasCommit = asAgent('git', ['rev-parse', '-q', '--verify', 'HEAD'], { cwd: WORK }).status === 0;
	if (!hasCommit || git('status', '--porcelain')) git('commit', '-q', '-m', `start of step ${step.id}`);
	return git('rev-parse', 'HEAD');
}

function changedFiles(startCommit) {
	const tracked = git('diff', '--name-only', startCommit);
	const untracked = git('ls-files', '--others', '--exclude-standard');
	return `${tracked}\n${untracked}`.split('\n').filter(Boolean);
}

// What the scripted user sees when the agent hands the work back.
function evaluate(step, startCommit, turn) {
	const changed = changedFiles(startCommit);
	return {
		passed: scenario.passes({ step, tools }),
		breaks: scenario.breaks({ step, turn, changed, startCommit, tools }),
		changed
	};
}

let server;
let serverStarts = 0;

async function startServer() {
	const output = openSync(join(OUT, 'besydr-serve.log'), 'a');
	server = spawn('besydr', ['serve'], {
		uid: AGENT_UID,
		gid: AGENT_GID,
		env: agentEnv,
		cwd: HOME,
		stdio: ['ignore', output, output]
	});
	server.exited = new Promise((resolve) => server.on('exit', resolve));
	const deadline = Date.now() + SOCKET_WAIT_MS;
	while (!existsSync(BESYDR_SOCKET)) {
		if (Date.now() > deadline) throw new Error('the Besydr server did not open its socket');
		await wait(200);
	}
	serverStarts += 1;
	if (serverStarts === 1) await wait(EMBEDDING_GRACE_MS);
}

// Waits until the lessons of the session are stored, then stops the server, so the next session
// starts from a settled store. Returns how long the learning took after the session ended.
async function stopServer() {
	const activity = join(BESYDR_DATA, 'activity.jsonl');
	const started = Date.now();
	let size = -1;
	let lastGrowth = started;
	while (Date.now() - lastGrowth < ACTIVITY_QUIET_MS && Date.now() - started < LEARNING_WAIT_MS) {
		const now = existsSync(activity) ? statSync(activity).size : 0;
		if (now !== size) {
			size = now;
			lastGrowth = Date.now();
		}
		await wait(500);
	}
	server.kill('SIGTERM');
	const exited = await Promise.race([
		server.exited.then(() => true),
		wait(SERVER_EXIT_WAIT_MS).then(() => false)
	]);
	if (!exited) {
		server.kill('SIGKILL');
		await server.exited;
	}
	return { learningMs: lastGrowth - started, serverKilled: !exited };
}

function setUpBesydr() {
	must(asAgent('besydr', ['config']), 'besydr config');
	const path = join(BESYDR_DATA, 'config/config.toml');
	// The template's `octohub:auto` does not say which model answers, so both models are named.
	const settings = {
		'model.name': process.env.BESYDR_MODEL,
		'decision.model': process.env.BESYDR_DECISION_MODEL,
		...arm.config
	};
	let config = readFileSync(path, 'utf8');
	for (const [key, value] of Object.entries(settings)) config = setConfigValue(config, key, value);
	writeFileSync(path, config);
	client.connectBesydr(tools);
	mkdirSync(join(OUT, 'besydr'), { recursive: true });
	writeFileSync(join(OUT, 'besydr', 'config.toml'), config);
	writeFileSync(
		join(OUT, 'besydr', 'config-check.txt'),
		must(asAgent('besydr', ['config']), 'besydr config')
	);
}

function saveState() {
	if (arm.besydr) {
		for (const name of ['learning', 'activity.jsonl', 'hook.log', 'server.log']) {
			const from = join(BESYDR_DATA, name);
			if (existsSync(from)) cpSync(from, join(OUT, 'besydr', name), { recursive: true });
		}
		const stats = asAgent('besydr', ['stats', '--json', '--days', '1']);
		writeFileSync(join(OUT, 'besydr-stats.json'), stats.stdout ?? '');
	}
	client.saveState(tools);
}

mkdirSync(join(OUT, 'transcripts'), { recursive: true });
writeFileSync(
	join(OUT, 'meta.json'),
	JSON.stringify(
		{
			scenario: scenario.name,
			arm: ARM,
			armSettings: arm,
			run: RUN,
			sessions: sessions.map((session) => ({
				id: session.id,
				steps: session.steps.map((step) => step.id)
			})),
			client: client.name,
			clientVersion: client.version(tools),
			clientModel: process.env.CLAUDE_MODEL,
			besydr: must(asAgent('besydr', ['--version']), 'besydr --version'),
			besydrCommit: process.env.BESYDR_COMMIT,
			besydrModel: arm.besydr ? process.env.BESYDR_MODEL : null,
			besydrDecisionModel: arm.besydr ? process.env.BESYDR_DECISION_MODEL : null,
			started: new Date().toISOString()
		},
		null,
		'\t'
	)
);

if (arm.besydr) setUpBesydr();

// Rule name to where its text first reached the agent: the session, and the step of the run.
const introduced = {};
let position = 0;

for (const [sessionPosition, session] of sessions.entries()) {
	if (arm.besydr) await startServer();
	let sessionId;
	let folds = 0;

	for (const step of session.steps) {
		const label = `s${session.id}-${step.id}`;

		// A step can be a fold of the conversation instead of a request.
		if (step.compact) {
			const turn = client.compact({ sessionId, label, tools });
			folds += 1;
			record({
				kind: 'compact',
				session: session.id,
				step: step.id,
				costUsd: turn.costUsd,
				wallMs: turn.wallMs,
				folds: turn.folds
			});
			log(`session ${session.id} step ${step.id}: conversation folded`);
			continue;
		}

		// A rule counts as known from the step after the one whose prompt states it.
		const known = (test) => Object.keys(introduced).filter((name) => test(introduced[name]));
		const knownEarlierSession = known((at) => at.session < sessionPosition);
		const knownThisSession = known((at) => at.session === sessionPosition && at.position < position);
		for (const name of step.states ?? []) introduced[name] ??= { session: sessionPosition, position };

		const startCommit = startStep(step);
		const turns = [client.runTurn({ prompt: step.prompt, sessionId, label: `${label}-turn0`, tools })];
		sessionId = turns[0].sessionId;
		const first = evaluate(step, startCommit, turns[0]);
		let current = first;
		const corrections = [];

		for (let round = 1; round <= MAX_CORRECTION_ROUNDS; round += 1) {
			const broken = Object.keys(current.breaks).filter((name) => current.breaks[name]);
			if (broken.length === 0 && current.passed) break;
			const message = [
				...broken.map((name) => scenario.rules[name].text),
				...(current.passed ? [] : [scenario.retryText])
			].join('\n\n');
			for (const name of broken) introduced[name] ??= { session: sessionPosition, position };
			const turn = client.runTurn({ prompt: message, sessionId, label: `${label}-turn${round}`, tools });
			turns.push(turn);
			corrections.push({ rules: broken, retry: !current.passed });
			current = evaluate(step, startCommit, turn);
		}

		const sum = (pick) => turns.reduce((total, turn) => total + (pick(turn) ?? 0), 0);
		const costUsd = sum((turn) => turn.costUsd);
		const wallMs = sum((turn) => turn.wallMs);
		record({
			kind: 'step',
			session: session.id,
			sessionPosition,
			step: step.id,
			position,
			afterFold: folds > 0,
			knownEarlierSession,
			knownThisSession,
			first: { passed: first.passed, breaks: first.breaks },
			corrections,
			final: { passed: current.passed, breaks: current.breaks },
			costUsd,
			modelTurns: sum((turn) => turn.modelTurns),
			inputTokens: sum((turn) => turn.usage.input_tokens),
			outputTokens: sum((turn) => turn.usage.output_tokens),
			cacheReadTokens: sum((turn) => turn.usage.cache_read_input_tokens),
			cacheWriteTokens: sum((turn) => turn.usage.cache_creation_input_tokens),
			wallMs,
			foldsByClient: sum((turn) => turn.folds.length),
			sessionId,
			changed: current.changed
		});
		const brokenFirst = Object.keys(first.breaks).filter((name) => first.breaks[name]);
		log(
			`session ${session.id} step ${step.id}: tests ${first.passed ? 'pass' : 'FAIL'} at first hand-back, ` +
				`broke [${brokenFirst.join(', ')}], ${corrections.length} correction(s), ` +
				`$${costUsd.toFixed(2)}, ${Math.round(wallMs / 1000)} s`
		);
		position += 1;
	}

	if (arm.besydr) record({ kind: 'learning', session: session.id, ...(await stopServer()) });
}

saveState();
log('done');
