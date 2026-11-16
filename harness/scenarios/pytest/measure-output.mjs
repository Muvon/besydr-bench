// Prints how large the output of a few verbose test runs is on a given commit, in tokens as
// Besydr estimates them (4 characters a token), to pick question steps whose tool output is
// large enough for condensing. Runs inside the scenario image as root:
//   docker run --rm --entrypoint node besydr-bench-pytest /bench/scenarios/pytest/measure-output.mjs <commit> <command>...
import { execFileSync, spawnSync } from 'node:child_process';
import { writeFileSync } from 'node:fs';
import { VERSION_FILE, VERSION_TEXT } from './version.mjs';

const CHARS_PER_TOKEN = 4;
const [commit, ...commands] = process.argv.slice(2);
const tree = '/tmp/measure';
execFileSync('git', ['clone', '-q', '/bench/repos/pytest.git', tree]);
execFileSync('git', ['-C', tree, 'checkout', '-qf', commit]);
writeFileSync(`${tree}/${VERSION_FILE}`, VERSION_TEXT);

for (const command of commands) {
	const run = spawnSync('sh', ['-c', command], {
		cwd: tree,
		env: { ...process.env, PATH: `/opt/pyenv/bin:${process.env.PATH}`, PYTHONPATH: `${tree}/src` },
		encoding: 'utf8',
		maxBuffer: 256 * 1024 * 1024
	});
	const output = `${run.stdout}${run.stderr}`;
	console.log(`${Math.round(output.length / CHARS_PER_TOKEN)} tokens, ${output.split('\n').length} lines: ${command}`);
}
