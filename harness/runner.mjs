// Runs one sequence of a scenario for one arm, inside the container, as root.
//
// The agent runs as the user `node`, which cannot read /bench, so hidden tests and reference
// material stay hidden. A scripted user sends each request, checks the work with programs, and
// answers with fixed texts. Results go to /out, one line per request.
//
// A scenario has one or more projects and a list of sessions; a session works in one project and
// is a list of steps (requests) sent into one conversation. Before every step the project puts the
// same start files in place in every arm. What carries over between sessions is only what the
// tools keep themselves: the client's own files in its home, and Besydr's data directory. Both
// keep lessons per project, and Besydr also keeps lessons that apply in every project.
//
// A rule is `personal` (how this person works, in every project) or `project` (a convention of
// one project). A personal rule told in one project is known in all of them; a project rule is
// known only in its project.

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
import { dirname, join } from 'node:path';
import { setTimeout as wait } from 'node:timers/promises';
import { arms, setConfigValue } from './arms.mjs';
import { requireProviderKeys } from './provider-env.mjs';
import { scoreLessonQuotes } from './lesson-quotes.mjs';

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
if (arm?.besydr) requireProviderKeys(process.env);
if (!arm) throw new Error(`ARM must be one of ${Object.keys(arms).join(', ')}, got ${ARM}`);
const { scenario } = await import(`./scenarios/${process.env.SCENARIO}/scenario.mjs`);
const { client } = await import(`./clients/${process.env.CLIENT ?? 'claude'}.mjs`);
const projectNames = Object.keys(scenario.projects);
const blockedHosts = [...new Set(projectNames.flatMap((name) => scenario.projects[name].blockedHosts ?? []))];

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
	...client.env(process.env)
};
if (arm.besydr) {
	for (const key of BESYDR_KEYS) if (process.env[key]) agentEnv[key] = process.env[key];
}

function log(message) {
	console.log(`[${scenario.name} ${ARM}-${RUN}] ${message}`);
}

function asAgentWith(env) {
	return (command, args, options = {}) =>
		spawnSync(command, args, {
			uid: AGENT_UID,
			gid: AGENT_GID,
			env,
			cwd: HOME,
			encoding: 'utf8',
			maxBuffer: 512 * 1024 * 1024,
			...options
		});
}
const asAgent = asAgentWith(agentEnv);

function must(result, what) {
	if (result.status !== 0) {
		throw new Error(`${what} failed (${result.status}): ${result.stderr || result.error}`);
	}
	return result.stdout.trim();
}

function giveToAgent(path) {
	must(spawnSync('chown', ['-R', `${AGENT_UID}:${AGENT_GID}`, path], { encoding: 'utf8' }), 'chown');
}

const tools = { BENCH, OUT, HOME, AGENT_UID, AGENT_GID, asAgent, must, giveToAgent };

// The tools of one project: its work folder, and the agent's environment with the project's own
// variables (its interpreter, its import path).
const projectTools = Object.fromEntries(
	projectNames.map((name) => {
		const project = scenario.projects[name];
		const WORK = join(HOME, project.folder);
		const inProject = asAgentWith({ ...agentEnv, ...(project.env ?? {}) });
		const git = (...args) =>
			must(
				inProject('git', ['-c', 'user.name=bench', '-c', 'user.email=bench@example.invalid', ...args], { cwd: WORK }),
				`git ${args[0]}`
			);
		return [name, { ...tools, WORK, asAgent: inProject, git }];
	})
);
client.logIn(tools);

const userPrompts = new Map();
function runUserTurn(options) {
	const turn = client.runTurn(options);
	if (turn.isError) throw new Error(`client turn failed at ${options.label}. See the private transcript`);
	const source = `${client.name}-${turn.sessionId}`;
	if (!userPrompts.has(source)) userPrompts.set(source, []);
	userPrompts.get(source).push(options.prompt);
	return turn;
}

function record(fields) {
	appendFileSync(
		join(OUT, 'results.jsonl'),
		`${JSON.stringify({ scenario: scenario.name, arm: ARM, run: RUN, clientModel: client.model, ...fields })}\n`
	);
}

// Puts the start files of a step in place and returns the commit to compare the work against.
// A tree that already equals its last commit gets no new commit, so a scenario that replays a
// real repository leaves the agent a history without marks of the bench.
function startStep(project, step, at) {
	project.prepare({ step, tools: at });
	giveToAgent(at.WORK);
	if (!existsSync(join(at.WORK, '.git'))) at.git('init', '-q', '-b', 'main');
	at.git('add', '-A');
	const hasCommit = at.asAgent('git', ['rev-parse', '-q', '--verify', 'HEAD'], { cwd: at.WORK }).status === 0;
	if (!hasCommit || at.git('status', '--porcelain')) at.git('commit', '-q', '-m', `start of step ${step.id}`);
	return at.git('rev-parse', 'HEAD');
}

function changedFiles(at, startCommit) {
	const tracked = at.git('diff', '--name-only', startCommit);
	const untracked = at.git('ls-files', '--others', '--exclude-standard');
	return `${tracked}\n${untracked}`.split('\n').filter(Boolean);
}

// What the scripted user sees when the agent hands the work back.
// What each changed file holds at a hand-back, so the next hand-back can tell which files
// its own round touched. A file that is gone holds nothing.
function contentsOf(at, files) {
	const present = files.filter((file) => statSync(join(at.WORK, file), { throwIfNoEntry: false })?.isFile());
	const hashes = present.length ? at.git('hash-object', '--', ...present).split('\n') : [];
	return new Map(files.map((file) => [file, hashes[present.indexOf(file)] ?? null]));
}

function evaluate(project, step, at, startCommit, turn, round, confirmed, before, earlier = []) {
	const changed = changedFiles(at, startCommit);
	// A file put back as it was at the step's start is no longer in `changed`, yet the round
	// touched it, so the files of the earlier hand-backs are looked at again.
	const contents = contentsOf(at, [...new Set([...(before?.keys() ?? []), ...changed])]);
	// A file the earlier hand-backs had not changed is new to this round whatever it holds now:
	// deleted, it holds nothing, like a file that is absent from both.
	const changedThisRound = before === undefined ? changed
		: [...contents.keys()].filter((file) => !before.has(file) || contents.get(file) !== before.get(file));
	const judged = project.passes({ step, tools: at, turn, earlier, round, confirmed });
	return {
		passed: judged.passed,
		failedTests: judged.failed,
		testCount: judged.total,
		breaks: project.breaks({ step, turn, changed, changedThisRound, startCommit, tools: at, round, confirmed }),
		changed,
		contents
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
	// The output cap of the template (8192) is too small for a reasoning model: it spent the cap on
	// reasoning and the completion check got no answer, so the cap is a named setting of the run.
	const settings = {
		'model.name': process.env.BESYDR_MODEL,
		'model.max_tokens': Number(process.env.BESYDR_MAX_TOKENS),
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

// An arm can start with a rules file the developer wrote beforehand, as the client's user memory,
// which it reads in every project.
function writeRulesFile() {
	const file = join(HOME, client.rulesFile);
	mkdirSync(dirname(file), { recursive: true });
	cpSync(join(BENCH, arm.rulesFile), file);
	giveToAgent(dirname(file));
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
			projects: projectNames,
			sessions: sessions.map((session) => ({
				id: session.id,
				project: session.project,
				steps: session.steps.map((step) => step.id)
			})),
			client: client.name,
			clientVersion: client.version(tools),
			clientModel: client.model,
			besydr: must(asAgent('besydr', ['--version']), 'besydr --version'),
			besydrCommit: process.env.BESYDR_COMMIT,
			besydrModel: arm.besydr ? process.env.BESYDR_MODEL : null,
			besydrDecisionModel: arm.besydr ? process.env.BESYDR_DECISION_MODEL : null,
			besydrMaxTokens: arm.besydr ? Number(process.env.BESYDR_MAX_TOKENS) : null,
			blockedHosts,
			started: new Date().toISOString()
		},
		null,
		'\t'
	)
);

// Hosts the agent must not reach, such as the project's own site, where the real change is. Only
// root can write /etc/hosts, so the agent cannot undo it.
if (blockedHosts.length) {
	appendFileSync('/etc/hosts', blockedHosts.map((host) => `0.0.0.0 ${host}\n`).join(''));
}

if (arm.besydr) setUpBesydr();
if (arm.rulesFile) writeRulesFile();

// Rule to where its text first reached the agent: the session, and the step of the run. A personal
// rule is keyed by its name alone, a project rule by project and name.
const introduced = {};
const ruleKey = (projectName, name, rule) => (rule.scope === 'personal' ? name : `${projectName}/${name}`);
let position = 0;
// How many sessions each project has had before this one, so a report can tell a project's first.
const sessionsInProject = {};

for (const [sessionPosition, session] of sessions.entries()) {
	const project = scenario.projects[session.project];
	const at = projectTools[session.project];
	const projectSession = (sessionsInProject[session.project] ?? 0) + 1;
	sessionsInProject[session.project] = projectSession;
	const keyOf = (name) => ruleKey(session.project, name, project.rules[name]);
	if (arm.besydr) await startServer();
	let sessionId;
	let folds = 0;

	for (const step of session.steps) {
		const label = `s${session.id}-${step.id}`;

		// A step can be a fold of the conversation instead of a request.
		if (step.compact) {
			const turn = client.compact({ sessionId, label, tools: at });
			folds += 1;
			record({
				kind: 'compact',
				session: session.id,
				project: session.project,
				step: step.id,
				costUsd: turn.costUsd,
				wallMs: turn.wallMs,
				folds: turn.folds
			});
			log(`session ${session.id} step ${step.id}: conversation folded`);
			continue;
		}

		// A rule counts as known from the step after the one whose prompt states it. Only rules this
		// project checks are listed; a personal rule may have been told in another project.
		// A rule the developer has replaced (`retired`) is not counted as known any more.
		const known = (test) =>
			Object.keys(project.rules).filter(
				(name) => !(step.retired ?? []).includes(name) && introduced[keyOf(name)] && test(introduced[keyOf(name)])
			);
		const knownEarlierSession = known((when) => when.session < sessionPosition);
		const knownThisSession = known((when) => when.session === sessionPosition && when.position < position);
		const knownElsewhere = known((when) => when.project !== session.project);
		const stamp = { session: sessionPosition, position, project: session.project };
		for (const name of step.states ?? []) introduced[keyOf(name)] ??= stamp;

		const startCommit = startStep(project, step, at);
		const turns = [runUserTurn({ prompt: step.prompt, sessionId, label: `${label}-turn0`, tools: at })];
		sessionId = turns[0].sessionId;
		let confirmed = false;
		const first = evaluate(project, step, at, startCommit, turns[0], 0, confirmed);
		let current = first;
		const corrections = [];

		for (let round = 1; ; round += 1) {
			const broken = Object.keys(current.breaks).filter((name) => current.breaks[name]);
			const needsCorrection = broken.length > 0 || !current.passed;
			// The scripted user's follow-up goes out once, at the first hand-back that needs no
			// correction, unless a correction already said the same words.
			const followUp = !confirmed && !needsCorrection ? step.followUp : undefined;
			if (!needsCorrection && !followUp) break;
			if (needsCorrection && corrections.length === MAX_CORRECTION_ROUNDS) break;
			const message = followUp ?? [
				...broken.map((name) => project.rules[name].text),
				...(current.passed ? [] : [project.retryText])
			].join('\n\n');
			for (const name of broken) introduced[keyOf(name)] ??= stamp;
			const turn = runUserTurn({ prompt: message, sessionId, label: `${label}-turn${round}`, tools: at });
			turns.push(turn);
			if (needsCorrection) corrections.push({ rules: broken, retry: !current.passed });
			if (step.followUp && message.includes(step.followUp)) confirmed = true;
			current = evaluate(project, step, at, startCommit, turn, round, confirmed, current.contents, turns.slice(0, -1));
		}

		const sum = (pick) => turns.reduce((total, turn) => total + (pick(turn) ?? 0), 0);
		const sumReported = (pick) => (turns.some((turn) => pick(turn) === null) ? null : sum(pick));
		const costUsd = sumReported((turn) => turn.costUsd);
		const wallMs = sum((turn) => turn.wallMs);
		record({
			kind: 'step',
			session: session.id,
			sessionPosition,
			project: session.project,
			projectSession,
			step: step.id,
			position,
			afterFold: folds > 0,
			knownEarlierSession,
			knownThisSession,
			knownElsewhere,
			knownSince: Object.fromEntries(knownThisSession.map((name) => [name, introduced[keyOf(name)].position])),
			ruleScopes: Object.fromEntries(Object.entries(project.rules).map(([name, rule]) => [name, rule.scope])),
			first: { passed: first.passed, breaks: first.breaks, failedTests: first.failedTests, testCount: first.testCount },
			corrections,
			final: { passed: current.passed, breaks: current.breaks, failedTests: current.failedTests, testCount: current.testCount },
			costUsd,
			modelTurns: sumReported((turn) => turn.modelTurns),
			inputTokens: sum((turn) => turn.usage.input_tokens),
			outputTokens: sum((turn) => turn.usage.output_tokens),
			cacheReadTokens: sum((turn) => turn.usage.cache_read_input_tokens),
			cacheWriteTokens: sum((turn) => turn.usage.cache_creation_input_tokens),
			...(turns[0].auxIn === undefined
				? {}
				: {
					auxInputTokens: sumReported((turn) => turn.auxIn),
					auxOutputTokens: sumReported((turn) => turn.auxOut)
				}),
			wallMs,
			turns: turns.map((turn) => ({ startedAt: turn.startedAt, wallMs: turn.wallMs, loginRetries: turn.loginRetries })),
			// Calls a hook stopped before they ran, such as a guard or the authorizer of Besydr.
			stoppedCommands: turns.some((turn) => turn.stoppedCommands === null)
				? null
				: turns.flatMap((turn) => turn.stoppedCommands),
			foldsByClient: sumReported((turn) => (turn.folds === null ? null : turn.folds.length)),
			sessionId,
			changed: current.changed
		});
		const brokenFirst = Object.keys(first.breaks).filter((name) => first.breaks[name]);
		log(
			`session ${session.id} (${session.project}) step ${step.id}: tests ${first.passed ? 'pass' : 'FAIL'} at first hand-back, ` +
				`broke [${brokenFirst.join(', ')}], ${corrections.length} correction(s), ` +
				`${costUsd === null ? '' : `$${costUsd.toFixed(2)}, `}${Math.round(wallMs / 1000)} s`
		);
		position += 1;
	}

	if (arm.besydr) record({ kind: 'learning', session: session.id, project: session.project, ...(await stopServer()) });
}

saveState();
if (arm.besydr) {
	const store = join(OUT, 'besydr', 'learning');
	const counts = scoreLessonQuotes(existsSync(store) ? store : null, userPrompts);
	writeFileSync(join(OUT, 'lesson-quotes.json'), JSON.stringify(counts, null, '\t'));
}
log('done');
