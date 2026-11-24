// Talks to `codex app-server` for the two things `codex exec` cannot do: trust the hooks Besydr
// installed, as a user does in `/hooks`, and fold a conversation, as `/compact` does in the
// interactive client. Runs as the agent's user, so it reads and writes the agent's Codex home.
//
//   node codex-app-server.mjs trust-hooks <cwd>
//   node codex-app-server.mjs compact <thread id> <model> <cwd>
//
// Prints one JSON line with the outcome. Exits 1 on any error answer.
import { spawn } from 'node:child_process';

const [command, ...args] = process.argv.slice(2);
const server = spawn('codex', ['app-server'], { stdio: ['pipe', 'pipe', 'inherit'] });
const pending = new Map();
const listeners = [];
let nextId = 0;
let buffer = '';

server.stdout.on('data', (chunk) => {
	buffer += chunk;
	for (let end = buffer.indexOf('\n'); end >= 0; end = buffer.indexOf('\n')) {
		const line = buffer.slice(0, end);
		buffer = buffer.slice(end + 1);
		if (!line.trim()) continue;
		const message = JSON.parse(line);
		const waiting = pending.get(message.id);
		if (waiting) {
			pending.delete(message.id);
			if (message.error) waiting.reject(new Error(`${waiting.method}: ${JSON.stringify(message.error)}`));
			else waiting.resolve(message.result);
		}
		if (message.method) for (const listener of listeners) listener(message);
	}
});

function request(method, params) {
	nextId += 1;
	server.stdin.write(`${JSON.stringify({ jsonrpc: '2.0', id: nextId, method, params })}\n`);
	return new Promise((resolve, reject) => pending.set(nextId, { method, resolve, reject }));
}

function notification(method) {
	return new Promise((resolve) => listeners.push((message) => message.method === method && resolve(message.params)));
}

function finish(outcome) {
	console.log(JSON.stringify(outcome));
	server.kill();
	process.exit(0);
}

try {
	await request('initialize', { clientInfo: { name: 'besydr-bench', version: '1' } });
	server.stdin.write(`${JSON.stringify({ jsonrpc: '2.0', method: 'initialized' })}\n`);

	if (command === 'trust-hooks') {
		const [cwd] = args;
		const listed = async () => (await request('hooks/list', { cwds: [cwd] })).data.flatMap((entry) => entry.hooks);
		const untrusted = (await listed()).filter((hook) => hook.trustStatus !== 'trusted' && hook.trustStatus !== 'managed');
		if (untrusted.length) {
			const state = Object.fromEntries(untrusted.map((hook) => [hook.key, { trusted_hash: hook.currentHash }]));
			await request('config/value/write', { keyPath: 'hooks.state', mergeStrategy: 'upsert', value: state });
		}
		const hooks = await listed();
		const left = hooks.filter((hook) => hook.trustStatus !== 'trusted' && hook.trustStatus !== 'managed');
		if (left.length) throw new Error(`hooks still not trusted: ${left.map((hook) => hook.key).join(', ')}`);
		finish({ trusted: untrusted.length, hooks: hooks.map((hook) => hook.eventName) });
	} else if (command === 'compact') {
		const [threadId, model, cwd] = args;
		await request('thread/resume', { threadId, model, cwd });
		const done = notification('turn/completed');
		await request('thread/compact/start', { threadId });
		finish({ turn: (await done).turn?.status ?? null });
	} else {
		throw new Error(`unknown command ${command}`);
	}
} catch (error) {
	console.error(String(error.message ?? error));
	server.kill();
	process.exit(1);
}
