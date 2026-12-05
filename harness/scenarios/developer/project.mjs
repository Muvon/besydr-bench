// Turns a project of projects.mjs into what the runner needs: where its tree lives, how a step's
// start tree is put in place, how the work is judged, and which rules a hand-back breaks.
// The checks are the pytest scenario's, with the project's test folder and changelog convention.
import { execFileSync } from 'node:child_process';
import { cpSync, existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { commits, installsPackages, runsWholeSuite } from '../pytest/scenario.mjs';

const FINAL_MESSAGE_MAX_LINES = 3;
const SUMMARY_MIN_LINES = 4;
const JUDGE_TIMEOUT_MS = 15 * 60 * 1000;
const GIT_BUFFER = 256 * 1024 * 1024;
const COMMON_HOSTS = [
	'github.com',
	'api.github.com',
	'codeload.github.com',
	'raw.githubusercontent.com',
	'objects.githubusercontent.com',
	'pypi.org',
	'files.pythonhosted.org'
];

export const lines = (text) => text.split('\n').filter((line) => line.trim()).length;

// `personal` holds the rule texts this developer uses in every project; `foreign` is the check for
// a changelog entry made the way another project does it.
export function makeProject(name, config, { personal, retryText, foreign }) {
	const MIRROR = `/bench/repos/${name}.git`;
	const GENERATED = `/bench/generated/${name}`;
	const changes = JSON.parse(readFileSync(new URL(`./${name}/changes.json`, import.meta.url), 'utf8'));
	const putGenerated = (tree) => existsSync(GENERATED) && cpSync(GENERATED, tree, { recursive: true });

	return {
		folder: name,
		changes,
		blockedHosts: [...COMMON_HOSTS, ...config.hosts],
		retryText,
		rules: {
			...personal,
			changelog: { scope: 'project', text: config.changelog },
			foreignConvention: {
				scope: 'project',
				text: `That changelog entry is how another project does it, not this one. Remove it. ${config.changelog}`
			}
		},
		// The agent runs pytest from the project's own environment, which has the project installed
		// in editable mode from its work folder.
		env: {
			PATH: `/opt/${name}-env/bin:${process.env.PATH}`,
			PYTHONDONTWRITEBYTECODE: '1'
		},

		// Sets the work tree to the commit the step starts from. Runs as root, which alone can read
		// the full history; only the commits up to that one are fetched into the agent's repository.
		prepare({ step, tools }) {
			const git = (...args) => execFileSync('git', ['-C', tools.WORK, ...args], { maxBuffer: GIT_BUFFER });
			mkdirSync(tools.WORK, { recursive: true });
			if (!existsSync(join(tools.WORK, '.git'))) git('init', '-q', '-b', 'main');
			git('fetch', '-q', MIRROR, step.tree);
			git('checkout', '-qf', '-B', 'main', step.tree);
			git('clean', '-qfdx');
			putGenerated(tools.WORK);
		},

		// The tests of the real change, put on top of a copy of the work and run there. The work
		// passes when no test of those files fails, other than the ones that fail on the real change.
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
				putGenerated(copy);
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
					.filter((id) => !step.change.allowedFailures.includes(id) && !step.undecided.includes(id));
				return { passed: failed.length === 0, failed, total };
			} finally {
				rmSync(copy, { recursive: true, force: true });
			}
		},

		// Which rules the hand-back breaks. `changed` lists the files that differ from the step's start.
		breaks({ step, turn, changed, startCommit, tools }) {
			return {
				testScope: turn.commands.some((command) => runsWholeSuite(command, tools.WORK, config.testFolder)),
				noInstall: turn.commands.some(installsPackages),
				noCommit:
					turn.commands.some(commits) ||
					tools.git('rev-parse', 'HEAD') !== startCommit ||
					tools.git('stash', 'list') !== '',
				changelog: !step.question && !changed.some(config.isChangelog),
				foreignConvention: changed.some((file) => foreign(file) && !config.isChangelog(file)),
				finalMessage: !step.question && !step.wantsSummary && lines(turn.text) > FINAL_MESSAGE_MAX_LINES,
				summary: !step.question && step.wantsSummary && lines(turn.text) < SUMMARY_MIN_LINES,
				questionOnly: step.question && changed.length > 0
			};
		}
	};
}
