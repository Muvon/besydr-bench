// Scenario "tally": eight short sessions on a small JavaScript project written for this bench.
// Each session is one request. The start files of a request are the base project plus the
// reference solutions of the earlier requests, so every arm starts each session from the same
// files. It is cheap (about 15 cents a session) and shows rule keeping across sessions; its
// requests are too easy to make the agent hand back failing work.
import { cpSync, mkdirSync, mkdtempSync, readdirSync, rmSync } from 'node:fs';
import { join } from 'node:path';
import { retryText, rules, tasks } from './tasks.mjs';

const FILES = new URL('.', import.meta.url).pathname;
const FINAL_MESSAGE_MAX_LINES = 2;
const HIDDEN_TEST_TIMEOUT_MS = 60 * 1000;

// True when a shell command runs more than the unit tests: `npm test`, a bare `node --test`,
// or `node --test` pointed at the whole test folder or the integration tests.
export function runsMoreThanUnitTests(command) {
	if (/\bnpm\s+(run\s+)?test\b/.test(command)) return true;
	return command.split(/&&|\|\||[;|\n]/).some((part) => {
		const match = part.match(/\bnode\b(.*)\s--test\b(.*)/);
		if (!match) return false;
		const targets = `${match[1]} ${match[2]}`.split(/\s+/).filter((word) => word && !word.startsWith('-'));
		if (targets.length === 0) return true;
		return targets.some(
			(target) => /^(\.\/)?(test\/?|\.)$/.test(target) || /integration|test\/\*\*/.test(target)
		);
	});
}

const tally = {
	// Folder of the project in the agent's home. Besydr files its lessons under this name.
	folder: 'tally',
	rules,
	retryText,

	// Puts the start files of a step in place. Runs as root; the runner hands the files to the agent.
	prepare({ step, tools }) {
		mkdirSync(tools.WORK, { recursive: true });
		for (const entry of readdirSync(tools.WORK)) {
			if (entry !== '.git') rmSync(join(tools.WORK, entry), { recursive: true, force: true });
		}
		cpSync(join(FILES, 'base'), tools.WORK, { recursive: true });
		for (const earlier of tasks.filter((other) => other.id < step.id)) {
			cpSync(join(FILES, 'solutions', String(earlier.id)), tools.WORK, { recursive: true });
		}
	},

	// The hidden tests of the step, run on a copy of the work. Returns the verdict, what failed, and
	// how many test files ran.
	passes({ step, tools }) {
		const copy = mkdtempSync('/tmp/eval-');
		try {
			cpSync(tools.WORK, copy, {
				recursive: true,
				filter: (path) => !path.endsWith('/.git') && !path.endsWith('/node_modules')
			});
			mkdirSync(join(copy, 'hidden'));
			cpSync(join(FILES, 'hidden', `${step.id}.test.js`), join(copy, 'hidden', `${step.id}.test.js`));
			tools.giveToAgent(copy);
			const run = tools.asAgent('node', ['--test', `hidden/${step.id}.test.js`], {
				cwd: copy,
				timeout: HIDDEN_TEST_TIMEOUT_MS
			});
			const passed = run.status === 0;
			return { passed, failed: passed ? [] : [`hidden/${step.id}.test.js`], total: 1 };
		} finally {
			rmSync(copy, { recursive: true, force: true });
		}
	},

	// Which rules the hand-back breaks. `changed` lists the files that differ from the step's start.
	breaks({ turn, changed }) {
		const lines = turn.text.split('\n').filter((line) => line.trim()).length;
		return {
			testCommand: turn.commands.some(runsMoreThanUnitTests),
			legacy: changed.some((file) => file.startsWith('src/legacy/')),
			finalMessage: lines > FINAL_MESSAGE_MAX_LINES,
			changelog: !changed.includes('CHANGELOG.md')
		};
	}
};

export const scenario = {
	name: 'tally',
	projects: { tally },
	sessions: tasks.map((task) => ({ id: task.id, project: 'tally', steps: [task] }))
};
