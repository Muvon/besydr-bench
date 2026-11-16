// Checks the scenario's own code paths without calling a model, inside the image, as root:
// for each request it prepares the work tree as the runner does, expects the judge to fail there,
// applies the real change to the source, and expects the judge to pass and no rule to break.
//
//   docker run --rm --entrypoint node besydr-bench-pytest /bench/scenarios/pytest/dryrun.mjs [count]
import { execFileSync, spawnSync } from 'node:child_process';
import { pytestProject as project, pytestSessions } from './scenario.mjs';

const MIRROR = '/bench/repos/pytest.git';
const HOME = '/home/node';
const WORK = `${HOME}/${project.folder}`;
const count = Number(process.argv[2] ?? 3);

const agentEnv = { HOME, PATH: process.env.PATH, ...project.env };
const asAgent = (command, args, options = {}) =>
	spawnSync(command, args, { uid: 1000, gid: 1000, env: agentEnv, cwd: HOME, encoding: 'utf8', maxBuffer: 512 * 1024 * 1024, ...options });
const must = (result, what) => {
	if (result.status !== 0) throw new Error(`${what} failed: ${result.stderr}`);
	return result.stdout.trim();
};
const git = (...args) => must(asAgent('git', args, { cwd: WORK }), `git ${args[0]}`);
const giveToAgent = (path) => execFileSync('chown', ['-R', '1000:1000', path]);
const tools = { HOME, WORK, asAgent, must, git, giveToAgent };

const requests = pytestSessions.flatMap((session) => session.steps).filter((step) => step.change).slice(0, count);
let wrong = 0;
for (const step of requests) {
	project.prepare({ step, tools });
	giveToAgent(WORK);
	const start = git('rev-parse', 'HEAD');
	const before = project.passes({ step, tools }).passed;
	// The real change to everything but the tests, the way an agent would leave it: uncommitted.
	// Without `doc/`, which the scenario's rules forbid and the judge does not need.
	const patch = execFileSync('git', [`--git-dir=${MIRROR}`, 'diff', step.change.parent, step.change.sha, '--', '.', ':!doc', ...step.change.tests.map((file) => `:!${file}`)]);
	execFileSync('git', ['-C', WORK, 'apply', '-'], { input: patch });
	giveToAgent(WORK);
	const after = project.passes({ step, tools }).passed;
	const changed = `${git('diff', '--name-only', start)}\n${git('ls-files', '--others', '--exclude-standard')}`.split('\n').filter(Boolean);
	const turn = { text: 'Done.', commands: ['python -m pytest testing/test_monkeypatch.py -q'] };
	const broken = Object.entries(project.breaks({ step, turn, changed, startCommit: start, tools })).filter(([, value]) => value).map(([name]) => name);
	const ok = !before && after && broken.length === 0;
	if (!ok) wrong += 1;
	console.log(`step ${step.id} ${step.change.sha.slice(0, 9)}: start ${before ? 'PASSES (wrong)' : 'fails'}, real change ${after ? 'passes' : 'FAILS (wrong)'}, rules broken [${broken.join(', ')}]`);
}
console.log(wrong ? `${wrong} wrong` : 'all right');
process.exit(wrong ? 1 : 0);
