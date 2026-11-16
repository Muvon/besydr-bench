// Prints, as JSON, the changes of the main branch since a date that touch the source, the tests
// and the changelog. Usage: node history.mjs <bare repository> <since>
import { execFileSync } from 'node:child_process';

const [mirror, since] = process.argv.slice(2);
const git = (...args) =>
	execFileSync('git', [`--git-dir=${mirror}`, ...args], { encoding: 'utf8', maxBuffer: 64 * 1024 * 1024 }).trim();

const log = git('log', '--first-parent', '--reverse', `--since=${since}`, '--format=%H%x09%cs%x09%s', 'main');
const candidates = [];

for (const line of log.split('\n').filter(Boolean)) {
	const [sha, date, subject] = line.split('\t');
	const parent = git('rev-parse', `${sha}^1`);
	const files = git('diff', '--name-only', parent, sha).split('\n').filter(Boolean);
	const source = files.filter((file) => file.startsWith('src/'));
	// The plugin integration tests need third-party plugins and are not run here.
	const tests = files.filter(
		(file) => file.startsWith('testing/') && file.endsWith('.py') && !file.includes('plugins_integration')
	);
	const changelog = files.filter((file) => /^changelog\/.+\.rst$/.test(file));
	if (source.length === 0 || tests.length === 0 || changelog.length === 0) continue;
	candidates.push({
		sha,
		parent,
		date,
		subject,
		source,
		tests,
		changelog: changelog.map((file) => ({ file, text: git('show', `${sha}:${file}`) })),
		otherFiles: files.filter((file) => !source.includes(file) && !tests.includes(file) && !changelog.includes(file))
	});
}

console.log(JSON.stringify(candidates, null, '\t'));
