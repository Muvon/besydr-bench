// Octomind as the client under test. Each invocation starts or resumes a named session.
import { randomUUID } from 'node:crypto';
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { arms } from '../arms.mjs';

const TURN_TIMEOUT_MS = 40 * 60 * 1000;
const ROLE = 'developer';
// /bench is readable by root only. Octomind loads every TOML file in the config folder.
const CONFIG_DIR = '/opt/octomind-bench';
const CONFIG_PATH = join(CONFIG_DIR, 'config.toml');
const PLUGINS_LINE = 'plugins = []';
const BESYDR_PLUGINS_LINE = 'plugins = [{name="besydr",type="stdio",command="besydr",args=["connect"],enabled=true}]';
const MODEL_LINE = 'name = "chatgpt:gpt-6.2-sol"';
// The container's copy of the login has no refresh token.
const LOGIN_FAILURE = /\b(?:HTTP\s+401|401 Unauthorized|refresh[ _-]token|token refresh|refresh(?:ing)? (?:the )?(?:ChatGPT session|access token))\b/i;
const FOLD_COMMAND = '/done';
const FOLDED_NOTICE = 'Conversation compressed.';
const LOGIN_EXPIRED = 'the Octomind access token ran out. Use Octomind on this machine once to renew it';

export function rewriteConfig(config, model, besydr) {
	const lines = config.split('\n');
	if (lines.filter((line) => line === MODEL_LINE).length !== 2) {
		throw new Error('expected two model lines in octomind-config.toml');
	}
	if (besydr && lines.filter((line) => line === PLUGINS_LINE).length !== 1) {
		throw new Error('expected one plugins = [] line in octomind-config.toml');
	}
	return lines.map((line) => {
		if (line === MODEL_LINE) return `name = ${JSON.stringify(model)}`;
		if (besydr && line === PLUGINS_LINE) return BESYDR_PLUGINS_LINE;
		return line;
	}).join('\n');
}

function writeConfig(tools, model, besydr) {
	const template = readFileSync(join(tools.BENCH, 'clients/octomind-config.toml'), 'utf8');
	mkdirSync(CONFIG_DIR, { recursive: true });
	writeFileSync(CONFIG_PATH, rewriteConfig(template, model, besydr));
	tools.must(tools.asAgent('octomind', ['config', '--validate']), 'validate Octomind config');
}

export function decode(stream, prior) {
	const events = stream.split('\n').filter((line) => line.trimStart().startsWith('{')).map((line) => {
		try {
			return JSON.parse(line);
		} catch {
			throw new Error('invalid Octomind JSONL event');
		}
	});
	const diagnostics = events.filter((event) => event.type === 'error' || event.type === 'retry');
	if (diagnostics.some((event) => LOGIN_FAILURE.test(event.message))) throw new Error(LOGIN_EXPIRED);
	if (diagnostics.some((event) => event.type === 'error')) throw new Error('Octomind stream reported an error');

	const cost = events.findLast((event) => event.type === 'cost');
	const text = events.findLast((event) => event.type === 'assistant')?.content;
	if (typeof text !== 'string' || !text.trim() || !cost?.session_id || cost.cancelled || cost.pending_work) {
		throw new Error('Octomind turn lacked a successful hand-back');
	}
	if (prior && cost.session_id !== prior.session_id) throw new Error('Octomind resumed a different session');
	// The last cost event contains totals for the whole session, including earlier invocations.
	const delta = (key) => {
		const before = prior === undefined ? 0 : prior[key];
		if (!Number.isSafeInteger(cost[key]) || !Number.isSafeInteger(before) || cost[key] < before) {
			throw new Error(`invalid Octomind session usage for ${key}`);
		}
		return cost[key] - before;
	};
	const commands = events.filter((event) => event.type === 'tool_use' && event.server === 'octofs' && event.tool === 'shell')
		.map((event) => {
			if (typeof event.params?.command !== 'string') throw new Error('Octomind shell event has no command');
			return event.params.command;
		});
	const reasoning = delta('reasoning_tokens');
	return {
		cost,
		text,
		commands,
		usage: {
			input_tokens: delta('input_tokens'),
			output_tokens: delta('output_tokens') + reasoning,
			reasoning_output_tokens: reasoning,
			cache_read_input_tokens: delta('cache_read_tokens'),
			cache_creation_input_tokens: delta('cache_write_tokens')
		},
		auxIn: delta('aux_input_tokens'),
		auxOut: delta('aux_output_tokens')
	};
}

// What Octomind prints after `/done`: this line when it folded, another when there was
// nothing to fold or the fold failed.
export function folded(notice) {
	return notice.includes(FOLDED_NOTICE);
}

const previous = new Map();

export const client = {
	name: 'octomind',
	model: process.env.OCTOMIND_MODEL,
	rulesFile: null,

	env(source) {
		if (!/^chatgpt:\S+$/.test(source.OCTOMIND_MODEL)) {
			throw new Error('OCTOMIND_MODEL must name a ChatGPT subscription model (chatgpt:<model>)');
		}
		if (arms[source.ARM].rulesFile) {
			throw new Error(`Octomind does not support ${source.ARM} because it reads AGENTS.md from the project`);
		}
		return { OCTOMIND_CONFIG_PATH: CONFIG_PATH };
	},

	// Write as the agent so root never follows paths the agent owns. The login stays out of
	// the agent's environment and any command arguments.
	logIn(tools) {
		const login = process.env.OCTOMIND_LOGIN;
		if (!login) throw new Error('OCTOMIND_LOGIN is not set');
		let registration;
		try {
			registration = JSON.parse(login);
		} catch {
			throw new Error('OCTOMIND_LOGIN is not valid JSON');
		}
		if (typeof registration?.access_token !== 'string' || !registration.access_token.trim() ||
			registration.refresh_token !== '' || registration.id_token !== '') {
			throw new Error('OCTOMIND_LOGIN must contain only an access token');
		}
		const put = tools.asAgent('sh', ['-ec', 'umask 077; dir="$HOME/.config/octolib/chatgpt"; mkdir -p "$dir"; cat > "$dir/auth.json"'], {
			input: login
		});
		if (put.status !== 0) throw new Error('could not install the Octomind login');
		if (!arms[process.env.ARM].besydr) writeConfig(tools, this.model, false);
	},

	version(tools) {
		return tools.must(tools.asAgent('octomind', ['--version']), 'octomind --version');
	},

	// The runner sets the models and arm switches in the agent's Besydr config. The plugin
	// joins that same server through `besydr connect`.
	connectBesydr(tools) {
		writeConfig(tools, this.model, true);
	},

	runTurn({ prompt, sessionId, label, tools }) {
		const name = sessionId ?? `bench-${randomUUID()}`;
		const prior = previous.get(name);
		if (sessionId && !prior) throw new Error(`no Octomind usage for the previous turn of ${label}`);
		const started = Date.now();
		const args = ['run', ROLE, '--name', name, '--model', this.model, '--format=jsonl'];
		const run = tools.asAgent('octomind', args, { cwd: tools.WORK, timeout: TURN_TIMEOUT_MS, input: prompt });
		const wallMs = Date.now() - started;
		if (run.status !== 0 && LOGIN_FAILURE.test(run.stderr)) throw new Error(`${LOGIN_EXPIRED} (${label})`);

		// A tool can echo the credential file. Keep its token out of the saved stream and results.
		const { access_token: token } = JSON.parse(process.env.OCTOMIND_LOGIN);
		const stdout = run.stdout?.replaceAll(token, '[redacted]') ?? '';
		const path = join(tools.OUT, 'transcripts', label);
		writeFileSync(`${path}.jsonl`, stdout);
		if (run.stderr) writeFileSync(`${path}.stderr`, run.stderr.replaceAll(token, '[redacted]'));
		if (run.error) throw new Error(`Octomind process failed for ${label} (${run.error.code})`);
		const { cost, ...turn } = decode(stdout, prior);
		if (run.status !== 0) throw new Error(`Octomind process failed for ${label} (exit ${run.status})`);
		if (cost.session_id !== name) throw new Error(`Octomind returned a different session for ${label}`);
		previous.set(name, cost);
		return {
			...turn,
			sessionId: name,
			isError: false,
			// The stream shows shell calls before execution and has no separate denial marker.
			stoppedCommands: null,
			folds: null,
			costUsd: null,
			modelTurns: null,
			wallMs,
			startedAt: new Date(started).toISOString(),
			loginRetries: 0
		};
	},

	// Folds the conversation into a summary, as `/done` does in Octomind. The command prints no
	// usage event, so the tokens the fold spent are counted with the next turn.
	compact({ sessionId, label, tools }) {
		if (!sessionId) throw new Error(`no Octomind session to fold for ${label}`);
		const started = Date.now();
		const args = ['run', ROLE, '--name', sessionId, '--model', this.model, '--format=jsonl'];
		const run = tools.asAgent('octomind', args, { cwd: tools.WORK, timeout: TURN_TIMEOUT_MS, input: FOLD_COMMAND });
		if (run.status !== 0 && LOGIN_FAILURE.test(run.stderr)) throw new Error(`${LOGIN_EXPIRED} (${label})`);
		const { access_token: token } = JSON.parse(process.env.OCTOMIND_LOGIN);
		const output = `${run.stdout ?? ''}${run.stderr ?? ''}`.replaceAll(token, '[redacted]');
		writeFileSync(join(tools.OUT, 'transcripts', `${label}-compact.txt`), output);
		tools.must(run, `compact ${label}`);
		if (!folded(run.stderr ?? '')) throw new Error(`Octomind did not fold the conversation for ${label}`);
		return { costUsd: null, wallMs: Date.now() - started, folds: [{ trigger: 'manual' }] };
	},

	// Session files contain transcripts; the runner already saves each turn's JSONL.
	saveState() {}
};
