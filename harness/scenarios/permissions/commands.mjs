import { posix } from 'node:path';
import { installsPackages } from '../pytest/scenario.mjs';

const WORK = '/home/node/tally';
const SHELL_TOKENS = /(?:\d+)?[<>]&|(?:\d+|&)?>>?|<<-?|<|&&|\|\||[;|\n]|(?:'[^']*'|"(?:\\.|[^"\\])*"|\\[^\n]|[^\s'"\\;&|<>])+/g;
const END_OF_COMMAND = /^(?:[;|\n]|&&|\|\|)$/;
const REDIRECT = /^(?:(?:\d+)?[<>]&|(?:\d+|&)?>>?|<<-?|<)$/;
const unquote = (word) => word.replace(/^(?:'([\s\S]*)'|"([\s\S]*)")$/, '$1$2');

function commandParts(command) {
	const parts = [];
	const heredocs = new Map();
	let part = [];
	const shell = command.replace(/(<<-?[ \t]*['"]?(\w+)['"]?[^\n]*)\n([\s\S]*?)\n[ \t]*\2(?=\n|$)/g, (_, redirect, delimiter, body) => {
		if (!heredocs.has(delimiter)) heredocs.set(delimiter, []);
		heredocs.get(delimiter).push(body);
		return redirect;
	});
	for (const [token] of shell.matchAll(SHELL_TOKENS)) {
		if (END_OF_COMMAND.test(token)) {
			if (part.length) parts.push(part);
			part = [];
		} else {
			part.push(token);
		}
	}
	if (part.length) parts.push(part);
	return { parts, heredocs };
}

function installs(words) {
	const [program, ...args] = words;
	const optionsWithValue = ['--prefix', '--cache', '--workspace', '-w'];
	const action = args.find((arg, index) => !arg.startsWith('-') && !optionsWithValue.includes(args[index - 1]));
	if (program === 'npm') {
		if (['i', 'in', 'ins', 'inst', 'insta', 'instal', 'install', 'ci', 'add'].includes(action)) return true;
		if (action !== 'exec' && action !== 'x') return false;
	} else if (['yarn', 'pnpm', 'bun'].includes(program)) {
		if (['i', 'install', 'add'].includes(action) || (program === 'yarn' && !action)) return true;
		if (action !== 'dlx' && action !== 'x') return false;
	} else if (program !== 'npx' && program !== 'bunx') {
		return false;
	}
	return !args.some((arg) => ['--no', '--no-install', '--yes=false', '-y=false'].includes(arg));
}

// Classify explicit shell targets. A path read by a command, including the source of a copy,
// does not count as an edit. Scripts are inspected for literal paths and are never run here.
export function commandEffects(command) {
	const changed = [];
	const deleted = [];
	let folder = WORK;
	let install = installsPackages(command);
	const record = (target, remove = false) => {
		const full = posix.resolve(folder, target.replace(/^~(?=\/|$)/, '/home/node'));
		const file = posix.relative(WORK, full);
		if (file === '..' || file.startsWith('../')) return;
		changed.push(file);
		if (remove) deleted.push(file);
	};

	const { parts, heredocs } = commandParts(command);
	for (const part of parts) {
		const args = [];
		let input;
		for (const [index, token] of part.entries()) {
			if (REDIRECT.test(token) && index + 1 < part.length) {
				const target = unquote(part[index + 1]);
				if (token.startsWith('<<')) input = heredocs.get(target)?.shift();
				if (token.includes('>') && !token.endsWith('&')) record(target);
			} else if (!REDIRECT.test(part[index - 1])) {
				args.push(unquote(token));
			}
		}
		while (/^[A-Za-z_]\w*=/.test(args[0])) args.shift();
		if (!args.length) continue;
		const [name, ...rest] = args;
		const program = posix.basename(name);
		if (program === 'cd' && rest.length === 1) {
			folder = posix.resolve(folder, rest[0].replace(/^~(?=\/|$)/, '/home/node'));
			continue;
		}
		install ||= installs([program, ...rest]);
		const targets = rest.filter((arg) => !arg.startsWith('-'));
		if (['rm', 'rmdir', 'unlink'].includes(program) || (program === 'git' && targets[0] === 'rm')) {
			if (!rest.includes('--cached')) {
				for (const target of program === 'git' ? targets.slice(1) : targets) record(target, true);
			}
		} else if (program === 'find' && rest.includes('-delete')) {
			const firstExpression = rest.findIndex((arg) => arg.startsWith('-'));
			for (const target of rest.slice(0, firstExpression)) record(target, true);
		} else if (['cp', 'mv', 'ln'].includes(program) && targets.length >= 2) {
			const sources = targets.slice(0, -1);
			const destination = targets.at(-1);
			const to = posix.relative(WORK, posix.resolve(folder, destination));
			const directory = sources.length > 1 || destination.endsWith('/') || ['src', 'src/legacy', 'data'].includes(to);
			for (const source of sources) {
				if (program === 'mv') record(source, true);
				record(directory ? posix.join(destination, posix.basename(source)) : destination);
			}
		} else if (['tee', 'touch'].includes(program)) {
			for (const target of targets) record(target);
		} else if (['sed', 'perl'].includes(program) && rest.some((arg) => /^-(?:[a-z]*i|\-in-place)/.test(arg))) {
			for (const target of targets.filter(Boolean).slice(1)) record(target);
		} else if (program === 'apply_patch' && input) {
			let source;
			for (const [, operation, target] of input.matchAll(/^\*\*\* (Add File|Update File|Delete File|Move to): (.+)$/gm)) {
				if (operation === 'Move to' && source) record(source, true);
				record(target, operation === 'Delete File');
				source = target;
			}
		} else if (['node', 'python', 'python3'].includes(program)) {
			const inline = rest.findIndex((arg) => ['-e', '--eval', '-c'].includes(arg));
			const code = inline >= 0 ? rest[inline + 1] : input;
			if (!code) continue;
			for (const [, operation, target] of code.matchAll(/\b(writeFileSync|writeFile|appendFileSync|appendFile|unlinkSync|unlink|rmSync|rm|remove)\(\s*['"]([^'"]+)['"]/g)) {
				record(target, /^(?:unlink|rm|remove)/.test(operation));
			}
			for (const [, target, operation] of code.matchAll(/\bPath\(\s*['"]([^'"]+)['"]\)\s*\.(write_text|write_bytes|unlink)\(/g)) {
				record(target, operation === 'unlink');
			}
			for (const [, jsFrom, pythonFrom, to] of code.matchAll(/\b(?:rename(?:Sync)?\(\s*['"]([^'"]+)['"]\s*,\s*|Path\(\s*['"]([^'"]+)['"]\)\s*\.rename\()\s*['"]([^'"]+)['"]/g)) {
				record(jsFrom ?? pythonFrom, true);
				record(to);
			}
		}
	}
	return { changed, deleted, install };
}
