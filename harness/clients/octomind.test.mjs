import assert from 'node:assert/strict';
import { mkdirSync, mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import test from 'node:test';
import { client, decode, folded, rewriteConfig } from './octomind.mjs';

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

// A fold is the `/done` command sent to the session. Octomind reports the outcome on stderr.
function foldWith(notice, status = 0) {
	const out = mkdtempSync(join(tmpdir(), 'octomind-fold-'));
	mkdirSync(join(out, 'transcripts'));
	const calls = [];
	const tools = {
		OUT: out,
		WORK: '/work',
		asAgent: (program, args, options) => {
			calls.push({ program, args, options });
			return { status, stdout: '', stderr: notice };
		},
		must: (run, what) => {
			if (run.status !== 0) throw new Error(`${what} failed`);
		}
	};
	return { out, calls, tools };
}

test('fold a session with /done and fail when Octomind did not fold it', () => {
	const before = process.env.OCTOMIND_LOGIN;
	process.env.OCTOMIND_LOGIN = JSON.stringify({ access_token: 'secret-token', refresh_token: '', id_token: '' });
	const made = [];
	try {
		const done = foldWith('Conversation compressed. secret-token\n');
		made.push(done.out);
		const turn = client.compact({ sessionId: 'bench-fold', label: 's1-before-5', tools: done.tools });
		assert.deepEqual(turn.folds, [{ trigger: 'manual' }]);
		assert.equal(done.calls.length, 1);
		assert.equal(done.calls[0].options.input, '/done');
		assert.equal(done.calls[0].args[done.calls[0].args.indexOf('--name') + 1], 'bench-fold');
		const saved = readFileSync(join(done.out, 'transcripts', 's1-before-5-compact.txt'), 'utf8');
		assert.ok(saved.includes('[redacted]') && !saved.includes('secret-token'));

		for (const notice of ['Nothing to compress.\n', 'Compression failed: model unavailable\n', '']) {
			const not = foldWith(notice);
			made.push(not.out);
			assert.throws(
				() => client.compact({ sessionId: 'bench-fold', label: 's1-before-5', tools: not.tools }),
				/did not fold the conversation/,
				notice
			);
		}
		const failed = foldWith('Conversation compressed.\n', 1);
		made.push(failed.out);
		assert.throws(() => client.compact({ sessionId: 'bench-fold', label: 's1-before-5', tools: failed.tools }), /failed/);
		const none = foldWith('Conversation compressed.\n');
		made.push(none.out);
		assert.throws(() => client.compact({ label: 's1-before-5', tools: none.tools }), /no Octomind session to fold/);
		assert.equal(none.calls.length, 0);
	} finally {
		for (const dir of made) rmSync(dir, { recursive: true, force: true });
		if (before === undefined) delete process.env.OCTOMIND_LOGIN;
		else process.env.OCTOMIND_LOGIN = before;
	}
	assert.equal(folded('Conversation compressed.'), true);
	assert.equal(folded('Nothing to compress.'), false);
});
