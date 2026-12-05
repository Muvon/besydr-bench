// Runs once while the image is built, as root: gives each project its own Python environment with
// its test dependencies, and installs the project in editable mode from the folder the agent will
// work in, so its entry points (pytest plugins, console scripts) are registered. The folder is then
// removed; each step puts the project's tree back at the same place.
//
// Build backends write files that git ignores, such as a version module. A tree checked out later
// lacks them, so they are kept in /bench/generated/<project>/ and copied into every tree.
import { execFileSync } from 'node:child_process';
import { cpSync, mkdirSync, rmSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { projects } from './projects.mjs';

const HOME = '/home/node';
const run = (command, args, options = {}) =>
	execFileSync(command, args, { stdio: ['ignore', 'inherit', 'inherit'], ...options });

for (const [name, project] of Object.entries(projects)) {
	const tree = join(HOME, name);
	const env = `/opt/${name}-env`;
	const pip = (...args) => run(`${env}/bin/pip`, ['install', '--no-cache-dir', '--quiet', ...args]);
	console.log(`installing ${name}`);
	run('git', ['clone', '-q', `/bench/repos/${name}.git`, tree]);
	run('python3', ['-m', 'venv', env]);
	pip('--upgrade', 'pip');
	for (const group of project.groups) pip('--group', `${tree}/pyproject.toml:${group}`);
	const extras = project.extras.length ? `[${project.extras.join(',')}]` : '';
	pip('-e', `${tree}${extras}`, ...(project.pins ?? []));

	const generated = execFileSync('git', ['-C', tree, 'ls-files', '--others', '--ignored', '--exclude-standard', 'src'], {
		encoding: 'utf8'
	})
		.split('\n')
		.filter((file) => file.endsWith('.py') && !file.includes('__pycache__'));
	for (const file of generated) {
		const target = join('/bench/generated', name, file);
		mkdirSync(dirname(target), { recursive: true });
		cpSync(join(tree, file), target);
	}
	console.log(`${name}: generated files kept: ${generated.join(', ') || 'none'}`);
	rmSync(tree, { recursive: true, force: true });
}
