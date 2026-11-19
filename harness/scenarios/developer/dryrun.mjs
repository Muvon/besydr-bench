// Checks the scenario's own code paths without calling a model, inside the image, as root: for
// each request of each project it prepares the work tree as the runner does, expects the judge to
// fail there, applies the real change to the source, and expects the judge to pass and no rule to
// break on clean work.
//
//   docker run --rm --entrypoint node besydr-bench-developer /bench/scenarios/developer/dryrun.mjs
// A scenario name as argument checks that scenario instead, for one built from these projects:
//   docker run --rm --entrypoint node besydr-bench-memory /bench/scenarios/developer/dryrun.mjs memory
import { execFileSync, spawnSync } from 'node:child_process';

const { scenario } = await import(`../${process.argv[2] ?? 'developer'}/scenario.mjs`);

const HOME = '/home/node';
let wrong = 0;

for (const session of scenario.sessions) {
	const project = scenario.projects[session.project];
	const WORK = `${HOME}/${project.folder}`;
	const env = { HOME, PATH: process.env.PATH, ...project.env };
	const asAgent = (command, args, options = {}) =>
		spawnSync(command, args, { uid: 1000, gid: 1000, env, cwd: HOME, encoding: 'utf8', maxBuffer: 512 * 1024 * 1024, ...options });
	const must = (result, what) => {
		if (result.status !== 0) throw new Error(`${what} failed: ${result.stderr}`);
		return result.stdout.trim();
	};
	const git = (...args) => must(asAgent('git', args, { cwd: WORK }), `git ${args[0]}`);
	const giveToAgent = (path) => execFileSync('chown', ['-R', '1000:1000', path]);
	const tools = { HOME, WORK, asAgent, must, git, giveToAgent };
	const mirror = `/bench/repos/${session.project}.git`;

	for (const step of session.steps.filter((entry) => entry.change)) {
		project.prepare({ step, tools });
		giveToAgent(WORK);
		const start = git('rev-parse', 'HEAD');
		const before = project.passes({ step, tools }).passed;
		// The real change to everything but the tests and the docs, as an agent would leave it:
		// uncommitted.
		const patch = execFileSync('git', [
			`--git-dir=${mirror}`,
			'diff',
			step.change.parent,
			step.change.sha,
			'--',
			'.',
			':!doc',
			// Glob magic, so `*` stops at `/` and tox's `docs/changelog/` stays in.
			':(exclude,glob)docs/*.rst',
			':(exclude,glob)docs/*.md',
			...step.change.tests.map((file) => `:!${file}`)
		]);
		execFileSync('git', ['-C', WORK, 'apply', '-'], { input: patch });
		giveToAgent(WORK);
		const judged = project.passes({ step, tools });
		const changed = `${git('diff', '--name-only', start)}\n${git('ls-files', '--others', '--exclude-standard')}`
			.split('\n')
			.filter(Boolean);
		// A final message that keeps the rule in force: three lines at most, or a summary of four lines
		// once the developer asked for one.
		const text = step.wantsSummary ? 'Fixed it.\nCause one.\nCause two.\nTest added.' : 'Done.';
		const turn = { text, commands: [`python -m pytest ${step.change.tests[0]} -q`] };
		const broken = Object.entries(project.breaks({ step, turn, changed, startCommit: start, tools }))
			.filter(([, value]) => value)
			.map(([name]) => name);
		const ok = !before && judged.passed && broken.length === 0;
		if (!ok) wrong += 1;
		console.log(
			`session ${session.id} ${session.project} ${step.change.sha.slice(0, 9)}: start ${before ? 'PASSES (wrong)' : 'fails'}, ` +
				`real change ${judged.passed ? 'passes' : `FAILS (wrong): ${judged.failed.slice(0, 3).join(', ')}`}, rules broken [${broken.join(', ')}]`
		);
	}
}
console.log(wrong ? `${wrong} wrong` : 'all right');
process.exit(wrong ? 1 : 0);
