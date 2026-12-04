// Inside the disposable scenario image, run the same judge as the live benchmark.
import assert from 'node:assert/strict';
import { execFileSync, spawnSync } from 'node:child_process';
import { readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { scenario } from './scenario.mjs';

const project = scenario.projects.pytest;
const tools = {
	WORK: '/home/node/pytest',
	giveToAgent: path => execFileSync('chown', ['-R', '1000:1000', path]),
	asAgent: (cmd, args, opts) => spawnSync(cmd, args, {
		...opts, env: { ...process.env, ...project.env, HOME: '/home/node' },
		uid: 1000, gid: 1000, encoding: 'utf8'
	})
};
const [session] = scenario.sessions;
const [help, fold, toml] = session.steps;
assert.ok(fold.compact);
for (const step of [help, toml]) {
	const judge = () => project.passes({ step, tools });
	project.prepare({ step, tools });
	const red = judge();
	assert.deepEqual(red.failed.sort(), [...step.change.judge].sort());
	project.prepare({ step: { ...step, tree: step.change.sha }, tools });
	const green = judge();
	assert.ok(green.passed && green.total > 0, JSON.stringify(green));
	// The requested feature works; introduce only the compatibility regression.
	const [file, before, after, expected] = step === help
		? ['helpconfig.py', 'if wrapped:\n', 'if not wrapped:\n                tw.line()\n            if wrapped:\n', 'test_empty_help_param']
		: ['config/__init__.py', 'except ValueError:\n            raise UsageError(\n                f"{self.inipath}: config option', 'except ValueError:\n            return global_level\n            raise UsageError(\n                f"{self.inipath}: config option', 'test_get_verbosity_invalid'];
	const path = join(tools.WORK, 'src/_pytest', file);
	const source = readFileSync(path, 'utf8');
	assert.equal(source.split(before).length, 2);
	writeFileSync(path, source.replace(before, after));
	const partial = judge();
	assert.equal(partial.passed, false);
	assert.ok(partial.failed.length && partial.failed.every(id => id.includes(expected)), JSON.stringify(partial));
	console.log(step.change.sha.slice(0, 9), 'parent failures:', red.failed.length, 'reference tests:', green.total, 'incomplete fix:', partial.failed);
}
