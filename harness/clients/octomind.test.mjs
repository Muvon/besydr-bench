import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import { client, decode, rewriteConfig } from './octomind.mjs';

const totals = {
	type: 'cost',
	session_id: 'bench-fixture',
	input_tokens: 100,
	output_tokens: 20,
	reasoning_tokens: 5,
	cache_read_tokens: 30,
	cache_write_tokens: 10,
	aux_input_tokens: 11,
	aux_output_tokens: 4
};
const answer = { type: 'assistant', session_id: totals.session_id, content: 'Done.' };
const shell = { type: 'tool_use', server: 'octofs', tool: 'shell', params: { command: 'node --test' } };
const jsonl = (...events) => events.map((event) => JSON.stringify(event)).join('\n') + '\n';

test('decode two turns and count only the usage added by the second turn', () => {
	const first = decode(jsonl(shell, answer, totals));
	assert.equal(first.text, 'Done.');
	assert.deepEqual(first.commands, ['node --test']);
	assert.deepEqual(first.usage, {
		input_tokens: 100, output_tokens: 25, reasoning_output_tokens: 5,
		cache_read_input_tokens: 30, cache_creation_input_tokens: 10
	});
	assert.deepEqual([first.auxIn, first.auxOut], [11, 4]);
	const nextTotals = {
		...totals, input_tokens: 140, output_tokens: 31, reasoning_tokens: 9,
		cache_read_tokens: 50, cache_write_tokens: 10, aux_input_tokens: 31, aux_output_tokens: 11
	};
	const second = decode(jsonl(totals, { ...shell, tool: 'view' }, { ...answer, content: 'Updated.' }, nextTotals), first.cost);
	assert.equal(second.text, 'Updated.');
	assert.deepEqual(second.commands, []);
	assert.deepEqual(second.usage, {
		input_tokens: 40, output_tokens: 15, reasoning_output_tokens: 4,
		cache_read_input_tokens: 20, cache_creation_input_tokens: 0
	});
	assert.deepEqual([second.auxIn, second.auxOut], [20, 7]);
});

test('reject a failed stream or a stream without an assistant hand-back', () => {
	assert.throws(() => decode(jsonl(answer, { type: 'error', message: 'request failed' }, totals)), /stream reported an error/);
	assert.throws(() => decode(jsonl(shell, totals)), /lacked a successful hand-back/);
	assert.throws(() => decode(jsonl(answer, { ...totals, pending_work: true })), /lacked a successful hand-back/);
});

test('explain sign-in failures without copying the original diagnostic', () => {
	const diagnostics = [
		{ type: 'error', message: 'HTTP 401: fake-token' },
		{ type: 'error', message: 'Refreshing the ChatGPT session failed: fake-token' },
		{ type: 'retry', message: 'Attempting token refresh' }
	];
	for (const diagnostic of diagnostics) {
		assert.throws(() => decode(jsonl(diagnostic)), {
			message: 'the Octomind access token ran out. Use Octomind on this machine once to renew it'
		});
	}
});

const template = readFileSync(new URL('./octomind-config.toml', import.meta.url), 'utf8');
const model = 'chatgpt:alternate-model';
const modelLine = 'name = "chatgpt:gpt-6.2-sol"';
const pluginsLine = 'plugins = []';

test('rewrite both models and enable the plugin only in a Besydr arm', () => {
	const bare = rewriteConfig(template, model, false);
	assert.equal(bare, template.replaceAll(modelLine, `name = "${model}"`));
	assert.equal(rewriteConfig(template, model, true), bare.replace(
		pluginsLine, 'plugins = [{name="besydr",type="stdio",command="besydr",args=["connect"],enabled=true}]'
	));
});

test('reject missing or duplicate settings in the template', () => {
	assert.throws(() => rewriteConfig(template.replace(modelLine, ''), model, false), /expected two model lines/);
	assert.throws(() => rewriteConfig(template + `${modelLine}\n`, model, true), /expected two model lines/);
	assert.throws(() => rewriteConfig(template.replace(pluginsLine, ''), model, true), /expected one plugins/);
	assert.throws(() => rewriteConfig(template + `${pluginsLine}\n`, model, true), /expected one plugins/);
});

test('reject the arm that needs a user-wide rules file', () => {
	assert.throws(() => client.env({ ARM: 'bare-rulesfile', OCTOMIND_MODEL: model }), /Octomind does not support bare-rulesfile/);
});
