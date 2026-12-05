import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import { build } from './scenario.mjs';
import { sessions } from './steps.mjs';

const read = (path) => JSON.parse(readFileSync(new URL(path, import.meta.url), 'utf8'));

test('a test the request does not decide is named with its reason and is a test of that change', () => {
	const marked = sessions.flatMap((session) =>
		session.steps.filter((step) => step.undecided?.length).map((step) => ({ project: session.project, step }))
	);
	assert.deepEqual(
		marked.map(({ project, step }) => [project, step.change]),
		[['click', '06b2a6787']]
	);
	for (const { project, step } of marked) {
		const change = read(`./${project}/changes.json`).find((candidate) => candidate.sha.startsWith(step.change));
		const request = read(`./${project}/requests.json`).changes[step.change];
		assert.ok(request.undecidedWhy.length > 40, 'the reason is written beside the test');
		for (const id of step.undecided) {
			assert.ok(change.tests.includes(id.split('::')[0]), `${id} is in a test file of the change`);
			assert.ok(!change.allowedFailures.includes(id), `${id} is not already an allowed failure`);
		}
	}
});

test('the graded step carries the tests its request does not decide', () => {
	const steps = build(sessions).flatMap((session) => session.steps);
	const click = steps.find((step) => step.change?.sha.startsWith('06b2a6787'));
	assert.deepEqual(click.undecided, ['tests/test_deprecations.py::test_unnormalized_name_on_a_refused_option_is_silent']);
	assert.ok(steps.every((step) => step.compact || Array.isArray(step.undecided)));
});
