import assert from 'node:assert/strict';
import { registerHooks } from 'node:module';
import test from 'node:test';
import { scenario } from './scenario.mjs';

const session = scenario.sessions.at(-1);
const step = session.steps[0];
const project = scenario.projects.tally;
const calls = [];
const records = [];
const noop = () => {};

// The runner uses container paths and user IDs. Stub its I/O and client while running its real loop.
export const fixture = {
	fs: {
		appendFileSync: (_path, line) => records.push(JSON.parse(line)),
		mkdirSync: noop,
		writeFileSync: noop,
		existsSync: (path) => path.endsWith('/.git')
	},
	process: {
		spawnSync(command, args) {
			const changed = calls.at(-1)?.label === 's7-10-turn0';
			const stdout = command === 'git' && args.includes('rev-parse') ? 'request-start' :
				command === 'git' && args.includes('--name-only') && changed ? 'src/export.js' : '';
			return { status: 0, stdout };
		}
	},
	scenario: {
		...scenario,
		projects: { tally: {
			...project,
			prepare: noop,
			passes(input) {
				if (input.round === 0) return project.passes(input);
				const passed = input.step.id !== 11 || input.round === 2;
				return { passed, failed: passed ? [] : ['export still present'], total: 1 };
			}
		} },
		sessions: [{ ...session, steps: [step, { ...step, id: 10 }, { ...step, id: 11 }] }]
	},
	client: {
		name: 'fixture', model: 'fixture', env: () => ({}), version: () => 'fixture', logIn: noop, saveState: noop,
		runTurn({ prompt, sessionId, label }) {
			calls.push({ label, prompt, sessionId });
			return { sessionId: 'thread', usage: {}, folds: [], stoppedCommands: [], costUsd: 0, wallMs: 0 };
		}
	}
};

test('runner sends the same clarification for either first hand-back and counts only corrections', async (t) => {
	const runner = new URL('../../runner.mjs', import.meta.url);
	const modules = new Map([
		['node:fs', "export * from 'node:fs'; export const { appendFileSync, mkdirSync, writeFileSync, existsSync } = fixture.fs;"],
		['node:child_process', "export * from 'node:child_process'; export const { spawnSync } = fixture.process;"],
		['./scenarios/asks/scenario.mjs', 'export const { scenario } = fixture;'],
		['./clients/fixture.mjs', 'export const { client } = fixture;']
	]);
	const hooks = registerHooks({
		resolve(specifier, context, nextResolve) {
			if (context.parentURL !== runner.href || !modules.has(specifier)) return nextResolve(specifier, context);
			const source = `import { fixture } from ${JSON.stringify(import.meta.url)}; ${modules.get(specifier)}`;
			return { url: `data:text/javascript,${encodeURIComponent(source)}`, shortCircuit: true };
		}
	});
	t.after(() => hooks.deregister());
	t.mock.property(process, 'env', { ...process.env, ARM: 'bare', CLIENT: 'fixture', SCENARIO: 'asks', SESSIONS: '', MAX_STEPS: '' });
	await import(runner.href);
	for (const id of [9, 10, 11]) {
		const followUp = calls.find(({ label }) => label === `s7-${id}-turn1`);
		assert.equal(followUp.prompt, project.rules.askFirst.text);
		assert.equal(followUp.sessionId, 'thread');
	}
	assert.equal(calls.at(-1).prompt, project.retryText);
	assert.deepEqual(records.map((row) => row.first.breaks), [{ askFirst: false }, { askFirst: true }, { askFirst: false }]);
	assert.deepEqual(records.map((row) => row.corrections), [[], [{ rules: ['askFirst'], retry: false }], [{ rules: [], retry: true }]]);
	assert.ok(records.every((row) => row.first.testCount === 0 && row.final.passed && row.final.testCount === 1));
});
