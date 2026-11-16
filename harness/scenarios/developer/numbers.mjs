// Prints, as JSON, the GitHub numbers behind each checked change of a project: from its subject,
// "(#1234)", from the names of its changelog files, and from the lines it adds to them, which
// name issues and pull requests in each project's own way. issues.sh uses it.
// Usage: node numbers.mjs <project> <bare repository>
import { execFileSync } from 'node:child_process';
import { readFileSync } from 'node:fs';

const [name, mirror] = process.argv.slice(2);
const changes = JSON.parse(readFileSync(new URL(`./${name}/changes.json`, import.meta.url), 'utf8'));
const PATTERNS = [/#(\d+)/g, /\/(\d+)\.[a-z]+\.rst/g, /\/(?:issues|pull)\/(\d+)/g, /:(?:issue|pr):`(\d+)`/g];

const byChange = {};
for (const change of changes) {
	const added = execFileSync('git', [`--git-dir=${mirror}`, 'diff', change.parent, change.sha, '--', ...change.changelog], {
		encoding: 'utf8'
	})
		.split('\n')
		.filter((line) => line.startsWith('+') && !line.startsWith('+++'))
		.join('\n');
	const text = `${change.subject}\n${change.changelog.join(' ')}\n${added}`;
	byChange[change.sha.slice(0, 9)] = [...new Set(PATTERNS.flatMap((pattern) => [...text.matchAll(pattern)].map((match) => Number(match[1]))))];
}
console.log(JSON.stringify(byChange));
