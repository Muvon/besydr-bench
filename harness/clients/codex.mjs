// Codex as the client under test, with the same functions as claude.mjs. Each turn is one
// `codex exec` process; a later turn of the same conversation is `codex exec resume`.
import { chmodSync, copyFileSync, cpSync, existsSync, mkdirSync, readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';

const TURN_TIMEOUT_MS = 40 * 60 * 1000;
const APP_SERVER_TIMEOUT_MS = 10 * 60 * 1000;
// The container's copy of the login has no refresh token (see codex-login.mjs). When the access
// token stops working, the run stops instead of recording failed turns as the agent's work.
const LOGIN_FAILURE = /401 Unauthorized|refresh token|Please sign in|codex login/i;
const HOOK_BLOCKED = /Command blocked by PreToolUse hook: .*\. Command: (.*)$/gm;
// Where the agent's user can run the app-server driver; /bench is readable by root only.
const DRIVER_FOLDER = '/opt/codex-tools';
const DRIVER = join(DRIVER_FOLDER, 'app-server.mjs');

// The model may run a shell command through a custom tool `exec`, whose input is JavaScript that
// calls `tools.exec_command({cmd, workdir})`, or through the tool `exec_command` itself. The JSON
// events of `codex exec` give the command without its folder, so the folder is read from here.
const EXEC_CALL = /exec_command\(\s*\{([\s\S]*?)\}\s*\)/g;
const STRING = String.raw`("(?:[^"\\]|\\.)*"|'(?:[^'\\]|\\.)*'|\x60[^\x60]*\x60)`;
const FIELD = (name) => new RegExp(String.raw`["']?\b${name}["']?\s*:\s*${STRING}`);

function literal(text) {
	if (text.startsWith('"')) return JSON.parse(text);
	return text.slice(1, -1).replace(/\\(.)/g, '$1');
}

// `codex exec` reports a command as the shell call that ran it: `/bin/bash -lc <command>`, with
// the command quoted as one shell word, which may join single- and double-quoted pieces.
// Returns the command with that quoting undone.
function unwrap(command) {
	const prefix = command.match(/^\S*\/(?:ba|z)?sh -lc /);
	if (!prefix) return command;
	const word = command.slice(prefix[0].length);
	let text = '';
	for (let index = 0; index < word.length; index += 1) {
		const char = word[index];
		if (char === "'") {
			const end = word.indexOf("'", index + 1);
			if (end === -1) return command;
			text += word.slice(index + 1, end);
			index = end;
		} else if (char === '"') {
			for (index += 1; index < word.length && word[index] !== '"'; index += 1) {
				if (word[index] === '\\' && '"\\$`'.includes(word[index + 1])) index += 1;
				text += word[index];
			}
			if (index >= word.length) return command;
		} else if (char === '\\') {
			index += 1;
			text += word[index] ?? '';
		} else if (/\s/.test(char)) {
			// More than one word: not the form Codex writes.
			return command;
		} else {
			text += char;
		}
	}
	return text;
}

function rolloutOf(home, threadId) {
	const folder = join(home, '.codex/sessions');
	if (!existsSync(folder)) return undefined;
	const name = readdirSync(folder, { recursive: true }).find((path) => String(path).endsWith(`${threadId}.jsonl`));
	return name && join(folder, String(name));
}

function rolloutLines(file) {
	if (!file || !existsSync(file)) return [];
	return readFileSync(file, 'utf8')
		.split('\n')
		.filter(Boolean)
		.map((line) => JSON.parse(line));
}

// The folder of each command the model ran in this turn, by command text.
function folders(lines) {
	const folderOf = new Map();
	for (const { payload } of lines) {
		if (payload?.type === 'function_call' && payload.name === 'exec_command') {
			const input = JSON.parse(payload.arguments ?? '{}');
			if (input.cmd && input.workdir) folderOf.set(input.cmd, input.workdir);
		}
		if (payload?.type === 'custom_tool_call') {
			for (const [, body] of String(payload.input ?? '').matchAll(EXEC_CALL)) {
				const cmd = body.match(FIELD('cmd'));
				const workdir = body.match(FIELD('workdir'));
				if (cmd && workdir) folderOf.set(literal(cmd[1]), literal(workdir[1]));
			}
		}
	}
	return folderOf;
}

export const client = {
	name: 'codex',
	model: process.env.CODEX_MODEL,
	rulesFile: '.codex/AGENTS.md',

	// Codex runs on the owner's ChatGPT subscription. An API key in the environment would bill
	// per token, so its presence stops the run.
	env(source) {
		for (const key of ['OPENAI_API_KEY', 'CODEX_API_KEY']) {
			if (source[key]) throw new Error(`${key} is set; the bench runs on the subscription`);
		}
		if (!source.CODEX_MODEL) throw new Error('CODEX_MODEL is not set');
		// The scripted user stands in for a person at the terminal. Besydr reads that from the
		// originator in the rollout's first line, which is `codex_exec` for a headless run; it would
		// then read each request as a brief a program wrote and learn no rules of the user from it.
		return { CODEX_INTERNAL_ORIGINATOR_OVERRIDE: 'codex-tui' };
	},

	// Puts the login run.sh copied from the host where Codex reads it. The config keeps the login
	// in that file and turns off what reaches outside the container on its own: the update check,
	// and web search, which could find the real change a request is made from.
	logIn(tools) {
		if (!process.env.CODEX_LOGIN) throw new Error('CODEX_LOGIN is not set');
		const folder = join(tools.HOME, '.codex');
		mkdirSync(folder, { recursive: true });
		writeFileSync(join(folder, 'auth.json'), process.env.CODEX_LOGIN, { mode: 0o600 });
		writeFileSync(
			join(folder, 'config.toml'),
			['cli_auth_credentials_store = "file"', 'check_for_update_on_startup = false', 'web_search = "disabled"', ''].join('\n')
		);
		mkdirSync(DRIVER_FOLDER, { recursive: true, mode: 0o755 });
		copyFileSync(join(tools.BENCH, 'clients/codex-app-server.mjs'), DRIVER);
		chmodSync(DRIVER, 0o644);
		tools.giveToAgent(folder);
	},

	version(tools) {
		return tools.must(tools.asAgent('codex', ['--version']), 'codex --version');
	},

	// Installs Besydr's hooks and trusts them, as a user does in `/hooks` after installing.
	connectBesydr(tools) {
		tools.must(tools.asAgent('besydr', ['install', 'codex']), 'besydr install codex');
		const trusted = tools.must(
			tools.asAgent('node', [DRIVER, 'trust-hooks', tools.HOME], { timeout: APP_SERVER_TIMEOUT_MS }),
			'trust the Codex hooks'
		);
		writeFileSync(join(tools.OUT, 'codex-hooks.json'), trusted);
	},

	// One headless turn. With a session id, it continues that session.
	runTurn({ prompt, sessionId, label, tools }) {
		const model = process.env.CODEX_MODEL;
		const flags = ['--json', '-m', model, '--dangerously-bypass-approvals-and-sandbox'];
		// The prompt goes on stdin (`-`), so a prompt that starts with a dash is not read as a flag.
		const args = sessionId ? ['exec', 'resume', ...flags, sessionId, '-'] : ['exec', ...flags, '-'];
		const before = rolloutLines(rolloutOf(tools.HOME, sessionId ?? '')).length;
		const started = Date.now();
		const startedAt = new Date(started).toISOString();
		const run = tools.asAgent('codex', args, { cwd: tools.WORK, timeout: TURN_TIMEOUT_MS, input: prompt });
		const wallMs = Date.now() - started;
		writeFileSync(join(tools.OUT, 'transcripts', `${label}.jsonl`), run.stdout ?? '');
		if (run.stderr) writeFileSync(join(tools.OUT, 'transcripts', `${label}.stderr`), run.stderr);

		let threadId = sessionId;
		let text = '';
		let usage;
		let failure;
		const ran = [];
		const stoppedCommands = [];
		for (const line of (run.stdout ?? '').split('\n')) {
			if (!line.trim()) continue;
			let event;
			try {
				event = JSON.parse(line);
			} catch {
				continue;
			}
			if (event.type === 'thread.started') threadId = event.thread_id;
			if (event.type === 'turn.completed') usage = event.usage;
			if (event.type === 'turn.failed') failure = event.error?.message ?? 'turn failed';
			const item = event.type === 'item.completed' ? event.item : undefined;
			if (item?.type === 'agent_message') text = item.text ?? '';
			if (item?.type === 'command_execution') ran.push(unwrap(item.command));
		}
		// A call a hook refused never ran, and breaks no rule. Codex leaves it out of the JSON events
		// and logs it on stderr only, with the command at the end of the line.
		for (const [, command] of (run.stderr ?? '').matchAll(HOOK_BLOCKED)) stoppedCommands.push(command);
		if (failure && LOGIN_FAILURE.test(failure)) throw new Error(`the Codex login failed for ${label}: ${failure}`);
		if (!threadId || (!usage && !failure)) {
			const reason = run.error ? String(run.error) : (run.stderr ?? '').slice(-600);
			throw new Error(`Codex gave no result for ${label}: ${reason}`);
		}

		const rollout = rolloutLines(rolloutOf(tools.HOME, threadId)).slice(before);
		const folderOf = folders(rollout);
		const commands = ran.map((command) => {
			const folder = folderOf.get(command);
			return folder && folder !== tools.WORK ? `cd ${folder} && ${command}` : command;
		});
		const input = usage?.input_tokens ?? 0;
		const cached = usage?.cached_input_tokens ?? 0;
		return {
			sessionId: threadId,
			text: failure ?? text,
			isError: Boolean(failure),
			commands,
			stoppedCommands,
			// Codex folds by itself near its context limit and records each fold in its session file.
			folds: rollout.filter((line) => line.type === 'compacted').map(() => ({ trigger: 'auto' })),
			// Codex reports tokens, not dollars.
			costUsd: 0,
			// One record per model call.
			modelTurns: rollout.filter((line) => line.type === 'token_usage_record').length,
			// In the same shape as Claude Code's: fresh input apart from the cached part.
			usage: {
				input_tokens: input - cached,
				cache_read_input_tokens: cached,
				cache_creation_input_tokens: usage?.cache_write_input_tokens ?? 0,
				output_tokens: usage?.output_tokens ?? 0,
				reasoning_output_tokens: usage?.reasoning_output_tokens ?? 0
			},
			wallMs,
			startedAt,
			loginRetries: 0
		};
	},

	// Folds the conversation into a summary, as `/compact` does in the interactive client.
	compact({ sessionId, label, tools }) {
		const started = Date.now();
		const run = tools.asAgent('node', [DRIVER, 'compact', sessionId, process.env.CODEX_MODEL, tools.WORK], {
			cwd: tools.WORK,
			timeout: APP_SERVER_TIMEOUT_MS
		});
		writeFileSync(join(tools.OUT, 'transcripts', `${label}-compact.json`), `${run.stdout ?? ''}${run.stderr ?? ''}`);
		tools.must(run, `compact ${label}`);
		return { costUsd: 0, wallMs: Date.now() - started, folds: [{ trigger: 'manual' }] };
	},

	// What Codex kept by itself between sessions: its memory database and its rules file.
	saveState(tools) {
		const folder = join(tools.HOME, '.codex');
		for (const name of ['memories_1.sqlite', 'AGENTS.md']) {
			if (existsSync(join(folder, name))) cpSync(join(folder, name), join(tools.OUT, 'codex-home', name), { recursive: true });
		}
	}
};
