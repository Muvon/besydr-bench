// Writes <project>/candidates.json: the changes of a project's main branch since a date that touch
// its source, its tests and its changelog. Usage: node history.mjs <project> <bare repository> <since>
import { execFileSync } from 'node:child_process';
import { mkdirSync, writeFileSync } from 'node:fs';
import { projects } from './projects.mjs';

const [name, mirror, since] = process.argv.slice(2);
const project = projects[name];
if (!project) throw new Error(`unknown project ${name}; known: ${Object.keys(projects).join(', ')}`);
const git = (...args) =>
	execFileSync('git', [`--git-dir=${mirror}`, ...args], { encoding: 'utf8', maxBuffer: 64 * 1024 * 1024 }).trim();

const log = git('log', '--first-parent', '--reverse', `--since=${since}`, '--format=%H%x09%cs%x09%s', project.branch);
const candidates = [];

for (const line of log.split('\n').filter(Boolean)) {
	const [sha, date, subject] = line.split('\t');
	const parent = git('rev-parse', `${sha}^1`);
	const files = git('diff', '--name-only', '--no-renames', parent, sha).split('\n').filter(Boolean);
	const source = files.filter(project.isSource);
	const tests = files.filter(project.isTest);
	const changelog = files.filter(project.isChangelog);
	if (source.length === 0 || tests.length === 0 || changelog.length === 0) continue;
	candidates.push({
		sha,
		parent,
		date,
		subject,
		source,
		tests,
		changelog,
		otherFiles: files.filter((file) => !source.includes(file) && !tests.includes(file) && !changelog.includes(file))
	});
}

const folder = new URL(`./${name}/`, import.meta.url);
mkdirSync(folder, { recursive: true });
writeFileSync(new URL('candidates.json', folder), `${JSON.stringify(candidates, null, '\t')}\n`);
console.log(`${name}: ${candidates.length} candidates`);
