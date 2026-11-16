// Finds, for each candidate change of one project, the tests that judge it, without calling a
// model, as harness/scenarios/pytest/validate.mjs does for pytest: the test files of change C fail
// on its parent and pass on C. Tests of those files that fail even on C are recorded as allowed.
//
// Runs inside the scenario image as root; selfcheck.sh starts it.
// Usage: node validate.mjs <project> [newest count]. Writes /out/<project>-changes.json.
import { execFile } from 'node:child_process';
import { cpSync, existsSync, readFileSync, writeFileSync } from 'node:fs';
import { promisify } from 'node:util';

const run = promisify(execFile);
const [name, newest] = process.argv.slice(2);
const MIRROR = `/bench/repos/${name}.git`;
const PYTHON = `/opt/${name}-env/bin/python`;
const GENERATED = `/bench/generated/${name}`;
const WORKERS = 4;
const TEST_TIMEOUT_MS = 15 * 60 * 1000;

const all = JSON.parse(readFileSync(new URL(`./${name}/candidates.json`, import.meta.url), 'utf8'));
const candidates = newest ? all.slice(-Number(newest)) : all;

async function git(tree, ...args) {
	return (await run('git', ['-C', tree, ...args], { maxBuffer: 64 * 1024 * 1024 })).stdout.trim();
}

// Runs pytest on the given targets in a tree and returns the ids that failed or errored.
async function failing(tree, targets) {
	const started = Date.now();
	let output = '';
	let exit = 0;
	try {
		output = (
			await run(PYTHON, ['-m', 'pytest', ...targets, '-q', '--tb=no', '-rfE', '-p', 'no:cacheprovider'], {
				cwd: tree,
				env: { ...process.env, PYTHONPATH: `${tree}/src`, PYTHONDONTWRITEBYTECODE: '1' },
				timeout: TEST_TIMEOUT_MS,
				maxBuffer: 64 * 1024 * 1024
			})
		).stdout;
	} catch (error) {
		output = `${error.stdout ?? ''}` || `${error.stderr ?? ''}`;
		exit = error.code ?? 1;
		if (error.killed) return { ids: [], exit: 'timeout', seconds: (Date.now() - started) / 1000, tail: '' };
	}
	const ids = output
		.split('\n')
		.filter((line) => /^(FAILED|ERROR) /.test(line))
		.map((line) => line.replace(/^(FAILED|ERROR) /, '').split(' - ')[0].trim());
	return {
		ids: [...new Set(ids)],
		exit,
		seconds: (Date.now() - started) / 1000,
		tail: output.trim().split('\n').slice(-2).join(' | ')
	};
}

async function checkout(tree, commit) {
	await git(tree, 'checkout', '-qf', commit);
	await git(tree, 'clean', '-qfdx');
	if (existsSync(GENERATED)) cpSync(GENERATED, tree, { recursive: true });
}

async function validate(candidate, tree) {
	await checkout(tree, candidate.parent);
	await git(tree, 'checkout', '-q', candidate.sha, '--', ...candidate.tests);
	const before = await failing(tree, candidate.tests);
	// Exit 2 or more means pytest did not get through the files, for example an import error of a
	// name the change adds. Those count as failing before, but only through the ids pytest names.
	if (before.ids.length === 0) {
		return { ...candidate, kept: false, reason: `no test fails before the change (${before.tail})`, before };
	}
	await checkout(tree, candidate.sha);
	const after = await failing(tree, candidate.tests);
	const stillFailing = before.ids.filter((id) => after.ids.includes(id));
	const kept = after.exit !== 'timeout' && after.exit < 2 && stillFailing.length === 0;
	return {
		...candidate,
		kept,
		reason: kept ? '' : `judging tests fail on the change itself: ${stillFailing.join(', ') || after.tail}`,
		judge: before.ids,
		allowedFailures: after.ids,
		seconds: Math.round(after.seconds)
	};
}

const queue = [...candidates];
const results = [];
await Promise.all(
	Array.from({ length: WORKERS }, async (_, worker) => {
		const tree = `/tmp/validate-${name}-${worker}`;
		await run('git', ['clone', '-q', MIRROR, tree]);
		for (let candidate = queue.shift(); candidate; candidate = queue.shift()) {
			const result = await validate(candidate, tree).catch((error) => ({
				...candidate,
				kept: false,
				reason: String(error).slice(0, 300)
			}));
			results.push(result);
			console.log(
				`${name} ${result.date} ${result.sha.slice(0, 9)} ${result.kept ? `kept: ${result.judge.length} judging test(s), ${result.allowedFailures.length} failing anyway, ${result.seconds} s` : `dropped: ${result.reason}`}`
			);
		}
	})
);

const kept = candidates
	.map((candidate) => results.find((result) => result.sha === candidate.sha))
	.filter((result) => result.kept)
	.map(({ sha, parent, date, subject, tests, changelog, judge, allowedFailures, seconds }) => ({
		sha,
		parent,
		date,
		subject,
		tests,
		changelog,
		judge,
		allowedFailures,
		seconds
	}));
writeFileSync(`/out/${name}-changes.json`, JSON.stringify(kept, null, '\t'));
console.log(`${name}: ${kept.length} of ${results.length} candidates kept`);
