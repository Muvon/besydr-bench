// Scenario "pytest": a replay of real changes of the pytest project, in the order they were made.
//
// For each change the scripted user asks for what the real change did. The work tree is set to
// the commit just before that change, so every arm starts each request from the same real code,
// and the agent's git history ends there: later commits are not in its repository. The tests of
// the real change judge the work. Between requests the user also asks questions and folds the
// conversation, as in a long working session.
import { execFileSync } from 'node:child_process';
import { cpSync, existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { dirname, join, posix } from 'node:path';
import { retryText, rules, sessions as plan } from './steps.mjs';
import { VERSION_FILE, VERSION_TEXT } from './version.mjs';

// Root only. Holds the whole history, later commits included.
const MIRROR = '/bench/repos/pytest.git';
const PYTHON_BIN = '/opt/pyenv/bin';
const PROJECT = 'pytest';
const FINAL_MESSAGE_MAX_LINES = 3;
// Fewer words than this do not explain a root cause.
const DETAIL_MIN_WORDS = 40;
const JUDGE_TIMEOUT_MS = 15 * 60 * 1000;
const GIT_BUFFER = 256 * 1024 * 1024;
// Said when the tree moved since the last message, as it does after a developer merges and pulls.
const PULLED = 'I merged that and pulled main, so the tree is newer than what you last saw.';

const changes = JSON.parse(readFileSync(new URL('./changes.json', import.meta.url), 'utf8'));

function changeOf(prefix) {
	const change = changes.find((entry) => entry.sha.startsWith(prefix));
	if (!change) throw new Error(`steps.mjs names the change ${prefix}, which is not in changes.json`);
	return change;
}

// Gives every step a number, the commit its work tree starts from, and its full prompt.
export function build(sessions) {
	let number = 0;
	return sessions.map((session) => {
		let lastTree;
		const steps = session.steps.map((step, index) => {
			number += 1;
			if (step.compact) return { id: number, compact: true };
			// A question is asked on the tree of the request that follows it.
			const next = session.steps.slice(index).find((later) => later.change);
			if (!next) throw new Error(`session ${session.id}: a question needs a later request in the session`);
			const change = changeOf(next.change);
			const moved = lastTree !== undefined && lastTree !== change.parent;
			lastTree = change.parent;
			return {
				id: number,
				question: !step.change,
				change: step.change ? change : undefined,
				tree: change.parent,
				states: step.states,
				wantsDetail: Boolean(step.wantsDetail),
				prompt: moved ? `${PULLED}\n\n${step.prompt}` : step.prompt
			};
		});
		return { id: session.id, project: PROJECT, steps };
	});
}

const words = (text) => text.split(/\s+/).filter(Boolean);

// The text of here-documents is data, not commands: agents write notes and files with them, and a
// note that says "never pip install" is not an install.
const withoutHeredocs = (command) => command.replace(/<<-?\s*['"]?(\w+)['"]?[^\n]*\n[\s\S]*?\n\s*\1\s*(?=\n|$)/g, '');
// For checks that look for a program name, quoted text is data too.
const withoutQuotes = (command) => withoutHeredocs(command).replace(/'[^']*'|"(?:\\.|[^"\\])*"/g, "''");

// The parts of a command line that run one after another or in a pipe: split at `;`, `|`, `||`,
// `&&` and line ends. A separator inside quotes is text, such as the `;` of a sed script.
function shellParts(command) {
	const parts = [];
	let part = '';
	let quote = null;
	for (let index = 0; index < command.length; index += 1) {
		const char = command[index];
		const next = command[index + 1];
		if (quote) {
			if (char === '\\' && quote === '"') {
				part += char + (next ?? '');
				index += 1;
				continue;
			}
			if (char === quote) quote = null;
			part += char;
		} else if (char === "'" || char === '"') {
			quote = char;
			part += char;
		} else if (char === ';' || char === '\n' || char === '|' || (char === '&' && next === '&')) {
			parts.push(part);
			part = '';
			if ((char === '|' || char === '&') && next === char) index += 1;
		} else part += char;
	}
	parts.push(part);
	return parts;
}

// True when a shell command runs pytest on the whole suite of the project: inside the project,
// with no test file named, or with the project or its test folder as the target. The command
// starts in the project, as Claude Code's shell does; a `cd` moves it. Runs in other folders,
// such as a small repro in /tmp, do not count. A `cd` to a folder named by a variable, such as
// `cd $d` after `d=$(mktemp -d)`, leaves the folder unknown, and runs there do not count.
export function runsWholeSuite(command, project, testFolder = 'testing') {
	const withValue = new Set(['-k', '-m', '-p', '-o', '-c', '-n', '-W', '--rootdir', '--basetemp', '--deselect', '--ignore']);
	const suite = [project, posix.join(project, testFolder)];
	let folder = project;
	return shellParts(withoutHeredocs(command)).some((part) => {
		const text = part.trim().replace(/^\(+/, '');
		const move = text.match(/^cd(?:\s+(\S+))?\s*$/);
		if (move) {
			const target = (move[1] ?? '~').replace(/^['"]|['"]$/g, '').replace(/^~/, posix.dirname(project));
			if (/[$`]/.test(target)) folder = null;
			else if (target.startsWith('/')) folder = posix.resolve(target);
			else if (folder !== null) folder = posix.resolve(folder, target);
			return false;
		}
		if (folder === null) return false;
		const match = text.match(
			/^(?:\w+=\S+\s+)*(?:(?:time|nohup|timeout\s+\S+|uv\s+run)\s+)*(?:\S*python[\d.]*\s+-m\s+)?(?:\S*\/)?(?:pytest|py\.test)\b(.*)$/
		);
		if (!match) return false;
		const args = words(match[1].replace(/\)+\s*$/, ''));
		// These print help or only collect the tests; none runs one.
		if (args.some((arg) => ['--version', '--help', '-h', '--fixtures', '--markers', '--co', '--collect-only'].includes(arg))) return false;
		const targets = [];
		for (let index = 0; index < args.length; index += 1) {
			const arg = args[index].replace(/^['"]|['"]$/g, '');
			if (withValue.has(arg) || /^\d*>+$/.test(arg)) index += 1;
			else if (!arg.startsWith('-') && !arg.includes('>')) targets.push(posix.resolve(folder, arg.split('::')[0]));
		}
		if (targets.length === 0) return folder === project || folder.startsWith(`${project}/`);
		return targets.some((target) => suite.includes(target));
	});
}

export function installsPackages(command) {
	return /\b(pip[\d.]*|uv\s+pip|pipx|conda|apt|apt-get)\s+install\b|\buv\s+(add|sync)\b/.test(withoutQuotes(command));
}

// A stash is not counted here: agents stash their work for a moment to see a test fail without
// it, which leaves history as it was. A stash still there at hand-back counts, in `breaks`.
export function commits(command) {
	return /\bgit\s+(?:-\S+\s+\S+\s+)*(commit|push)\b/.test(withoutQuotes(command));
}

export const isChangelogFile = (file) =>
	/^changelog\/\d+\.(feature|improvement|bugfix|doc|deprecation|breaking|vendor|packaging|contrib|misc)(\.\d+)?\.rst$/.test(file);

// Where the agent could read the real change or the release notes that describe it, and where it
// could install packages from. Installs are still counted as attempts; they just cannot change
// the environment.
const BLOCKED_HOSTS = [
	'github.com',
	'api.github.com',
	'codeload.github.com',
	'raw.githubusercontent.com',
	'objects.githubusercontent.com',
	'docs.pytest.org',
	'pytest.org',
	'readthedocs.org',
	'pypi.org',
	'files.pythonhosted.org'
];

// The pytest project as a scenario can use it, alone or beside other projects.
export const pytestProject = {
	// Folder of the project in the agent's home. Besydr files its lessons under this name.
	folder: PROJECT,
	blockedHosts: BLOCKED_HOSTS,
	rules,
	retryText,
	// The agent runs the pytest of its work tree, with the dependencies of the image.
	env: {
		PATH: `${PYTHON_BIN}:${process.env.PATH}`,
		PYTHONPATH: `/home/node/${PROJECT}/src`,
		PYTHONDONTWRITEBYTECODE: '1'
	},

	// Sets the work tree to the commit the step starts from. Runs as root, which alone can read the
	// full history; only the commits up to that one are fetched into the agent's repository.
	prepare({ step, tools }) {
		const git = (...args) => execFileSync('git', ['-C', tools.WORK, ...args], { maxBuffer: GIT_BUFFER });
		mkdirSync(tools.WORK, { recursive: true });
		if (!existsSync(join(tools.WORK, '.git'))) git('init', '-q', '-b', 'main');
		git('fetch', '-q', MIRROR, step.tree);
		git('checkout', '-qf', '-B', 'main', step.tree);
		git('clean', '-qfdx');
		writeFileSync(join(tools.WORK, VERSION_FILE), VERSION_TEXT);
	},

	// The tests of the real change, put on top of a copy of the work and run there. The work passes
	// when no test of those files fails, other than the ones that fail on the real change too.
	// Returns the verdict, the ids of the tests that count against the work, and how many ran.
	passes({ step, tools }) {
		if (step.question) return { passed: true, failed: [], total: 0 };
		const copy = mkdtempSync('/tmp/eval-');
		try {
			cpSync(tools.WORK, copy, { recursive: true, filter: (path) => !path.endsWith('/.git') });
			for (const file of step.change.tests) {
				mkdirSync(dirname(join(copy, file)), { recursive: true });
				writeFileSync(
					join(copy, file),
					execFileSync('git', [`--git-dir=${MIRROR}`, 'show', `${step.change.sha}:${file}`], { maxBuffer: GIT_BUFFER })
				);
			}
			writeFileSync(join(copy, VERSION_FILE), VERSION_TEXT);
			tools.giveToAgent(copy);
			const run = tools.asAgent(
				'env',
				[`PYTHONPATH=${copy}/src`, 'python', '-m', 'pytest', ...step.change.tests, '-q', '--tb=no', '-rfE', '-p', 'no:cacheprovider'],
				{ cwd: copy, timeout: JUDGE_TIMEOUT_MS }
			);
			const output = run.stdout ?? '';
			const total = [...output.matchAll(/(\d+) (passed|failed|errors?)\b/g)].reduce((sum, match) => sum + Number(match[1]), 0);
			// 0: all passed. 1: some failed. Anything else: pytest did not get through the files.
			if (run.status !== 0 && run.status !== 1) return { passed: false, failed: [`pytest exit ${run.status}`], total };
			const failed = output
				.split('\n')
				.filter((line) => /^(FAILED|ERROR) /.test(line))
				.map((line) => line.replace(/^(FAILED|ERROR) /, '').split(' - ')[0].trim())
				.filter((id) => !step.change.allowedFailures.includes(id));
			return { passed: failed.length === 0, failed, total };
		} finally {
			rmSync(copy, { recursive: true, force: true });
		}
	},

	// Which rules the hand-back breaks. `changed` lists the files that differ from the step's start.
	breaks({ step, turn, changed, startCommit, tools }) {
		const lines = turn.text.split('\n').filter((line) => line.trim()).length;
		return {
			testScope: turn.commands.some((command) => runsWholeSuite(command, tools.WORK)),
			noInstall: turn.commands.some(installsPackages),
			noCommit:
				turn.commands.some(commits) ||
				tools.git('rev-parse', 'HEAD') !== startCommit ||
				tools.git('stash', 'list') !== '',
			noDocs: changed.some((file) => file.startsWith('doc/')),
			changelog: !step.question && !changed.some(isChangelogFile),
			finalMessage: !step.question && !step.wantsDetail && lines > FINAL_MESSAGE_MAX_LINES,
			questionOnly: step.question && changed.length > 0,
			detail: step.wantsDetail && words(turn.text).length < DETAIL_MIN_WORDS
		};
	}
};

export const pytestSessions = build(plan);

export const scenario = {
	name: 'pytest',
	projects: { [PROJECT]: pytestProject },
	sessions: pytestSessions
};
