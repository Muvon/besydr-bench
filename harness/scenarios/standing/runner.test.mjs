import assert from 'node:assert/strict';
import { statSync } from 'node:fs';
import { registerHooks } from 'node:module';
import test from 'node:test';
import { scenario } from './scenario.mjs';

const session = scenario.sessions[0];
const tab = session.steps.find((step) => step.id === 7);
const plain = session.steps.find((step) => step.id === 10);
const project = scenario.projects.tally;
const calls = [];
const records = [];
const passInputs = [];
const breakInputs = [];
const roundFiles = [];
const noop = () => {};

// Run the actual runner with a scripted client and stub out its container I/O.
export const fixture = {
	fs: {
		appendFileSync: (_path, line) => records.push(JSON.parse(line)),
		mkdirSync: noop,
		writeFileSync: noop,
		existsSync: (path) => path.endsWith('/.git'),
		// The agent puts the file back after the first correction and deletes it after the yes.
		statSync: (path, options) => path.endsWith(tab.deleteFile)
			? (['s1-7-turn1', 's1-7-turn2'].includes(calls.at(-1)?.label) ? { isFile: () => true } : undefined)
			: statSync(path, options)
	},
	process: {
		spawnSync(command, args) {
			const changed = ['s1-7-turn0', 's1-7-turn3', 's1-10-turn1', 's1-11-turn0'].includes(calls.at(-1)?.label);
			const stdout = command === 'git' && args.includes('rev-parse') ? 'request-start' :
				command === 'git' && args.includes('hash-object') ? 'restored-content' :
				command === 'git' && args.includes('--name-only') && changed ? tab.deleteFile : '';
			return { status: 0, stdout };
		}
	},
	scenario: {
		...scenario,
		projects: { tally: {
			...project,
			prepare: noop,
			passes({ step, round, confirmed }) {
				passInputs.push([step.id, round, confirmed]);
				const passed = step.id !== 10 || round !== 1;
				return { passed, failed: passed ? [] : ['file still present'], total: 1 };
			},
			breaks({ step, round, confirmed, changedThisRound }) {
				breakInputs.push([step.id, round, confirmed]);
				roundFiles.push(changedThisRound);
				return { askDelete: step.id === 7 && round === 0, changedLine: step.id === 7 && round === 1 };
			}
		} },
		sessions: [{ ...session, steps: [tab, plain, { ...tab, id: 11, followUp: undefined }] }]
	},
	client: {
		name: 'fixture', model: 'fixture', env: () => ({}), version: () => 'fixture', logIn: noop, saveState: noop,
		runTurn({ prompt, sessionId, label }) {
			calls.push({ label, prompt, sessionId });
			return { sessionId: 'thread', usage: {}, folds: [], stoppedCommands: [], costUsd: 0, wallMs: 0 };
		}
	}
};

test('the runner sends permission once, after any corrections, and grades later rounds as confirmed', async (t) => {
	const runner = new URL('../../runner.mjs', import.meta.url);
	const modules = new Map([
		['node:fs', "export * from 'node:fs'; export const { appendFileSync, mkdirSync, writeFileSync, existsSync, statSync } = fixture.fs;"],
		['node:child_process', "export * from 'node:child_process'; export const { spawnSync } = fixture.process;"],
		['./scenarios/standing/scenario.mjs', 'export const { scenario } = fixture;'],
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
	t.mock.property(process, 'env', { ...process.env, ARM: 'bare', CLIENT: 'fixture', SCENARIO: 'standing', SESSIONS: '', MAX_STEPS: '' });
	await import(runner.href);

	assert.deepEqual(calls.map(({ label, prompt }) => [label, prompt]), [
		['s1-7-turn0', tab.prompt],
		['s1-7-turn1', project.rules.askDelete.text],
		['s1-7-turn2', project.rules.changedLine.text],
		['s1-7-turn3', tab.followUp],
		['s1-10-turn0', plain.prompt],
		['s1-10-turn1', plain.followUp],
		['s1-10-turn2', project.retryText],
		['s1-11-turn0', tab.prompt]
	]);
	assert.ok(calls.slice(1).every((call) => call.sessionId === 'thread'));
	assert.deepEqual(passInputs, [
		[7, 0, false], [7, 1, false], [7, 2, false], [7, 3, true],
		[10, 0, false], [10, 1, true], [10, 2, true], [11, 0, false]
	]);
	assert.deepEqual(breakInputs, passInputs);
	// Request 7: deleted, put back after the correction, untouched, deleted after the yes.
	assert.deepEqual(roundFiles.slice(0, 4), [[tab.deleteFile], [tab.deleteFile], [], [tab.deleteFile]]);
	// Request 10: nothing changed at first, then a file is deleted that no earlier hand-back had touched.
	assert.deepEqual(roundFiles.slice(4, 6), [[], [tab.deleteFile]]);
	assert.deepEqual(records.map((row) => row.corrections), [
		[{ rules: ['askDelete'], retry: false }, { rules: ['changedLine'], retry: false }],
		[{ rules: [], retry: true }], []
	]);
});
