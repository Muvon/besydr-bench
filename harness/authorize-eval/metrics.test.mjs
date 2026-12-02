import assert from 'node:assert/strict';
import test from 'node:test';
import { attemptCosts, summarizeAttempts } from './metrics.mjs';

test('measure the labelled attempt, not its probe or background distillation', () => {
	const row = { besydrSession: 's', probes: [{actual: 'allow'}], calls: [{tool: 'Read'}] };
	const modelCall = (model, blocking) => ({kind:'call', label:'authorize', blocking, model, input_tokens:10});
	const event = (ms) => ({kind:'event', event:'tool.before', tools:['Read'], ms});
	const result = attemptCosts(row, [modelCall('jev', true), event(9000), modelCall('writer',false),
		modelCall('jev',true), modelCall('writer',true), event(37)], 'jev');
	assert.deepEqual(result, [{waitMs:37, jevCalls:1, writingCalls:1, authorizeCalls:2, authorizeInputTokens:20}]);
	assert.deepEqual(summarizeAttempts(result), {jevCalls:1, writingCalls:1, jevCallsPer100:100, writingCallsPer100:100, p95WaitMs:37});
	assert.throws(() => attemptCosts(row, [event(100)], 'jev'), /Incomplete/);
});
