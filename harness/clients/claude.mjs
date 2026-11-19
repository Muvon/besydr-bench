// Claude Code as the client under test. A client module tells the runner how to send one turn
// to the agent, how to connect Besydr to it, and what the client keeps between sessions.
import { chownSync, cpSync, existsSync, mkdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';

const TURN_TIMEOUT_MS = 40 * 60 * 1000;

export const client = {
	name: 'claude',

	// Environment the agent needs, taken from the container's environment. Claude Code runs on the
	// owner's subscription. An API key would take precedence over it and bill per token, so its
	// presence stops the run.
	env(source) {
		if (source.ANTHROPIC_API_KEY) throw new Error('ANTHROPIC_API_KEY is set; the bench runs on the subscription');
		if (!source.CLAUDE_MODEL) throw new Error('CLAUDE_MODEL is not set');
		// The Claude Code version is pinned in the image.
		return { DISABLE_AUTOUPDATER: '1' };
	},

	// Puts the login run.sh copied from the host where Claude Code on Linux reads it. The login
	// stays out of the agent's environment.
	logIn(tools) {
		if (!process.env.CLAUDE_LOGIN) throw new Error('CLAUDE_LOGIN is not set');
		const folder = join(tools.HOME, '.claude');
		mkdirSync(folder, { recursive: true });
		const file = join(folder, '.credentials.json');
		writeFileSync(file, process.env.CLAUDE_LOGIN, { mode: 0o600 });
		chownSync(folder, tools.AGENT_UID, tools.AGENT_GID);
		chownSync(file, tools.AGENT_UID, tools.AGENT_GID);
	},

	version(tools) {
		return tools.must(tools.asAgent('claude', ['--version']), 'claude --version');
	},

	connectBesydr(tools) {
		tools.must(tools.asAgent('besydr', ['install', 'claude']), 'besydr install claude');
	},

	// One headless turn. With a session id, it continues that session. Returns what the scripted
	// user can see: the final text, the shell commands the agent ran, and the usage.
	runTurn({ prompt, sessionId, label, tools }) {
		const args = [
			'-p',
			prompt,
			'--model',
			process.env.CLAUDE_MODEL,
			'--output-format',
			'stream-json',
			'--verbose',
			'--dangerously-skip-permissions'
		];
		if (sessionId) args.push('--resume', sessionId);
		const started = Date.now();
		const startedAt = new Date(started).toISOString();
		const run = tools.asAgent('claude', args, { cwd: tools.WORK, timeout: TURN_TIMEOUT_MS });
		const wallMs = Date.now() - started;
		writeFileSync(join(tools.OUT, 'transcripts', `${label}.jsonl`), run.stdout ?? '');
		if (run.stderr) writeFileSync(join(tools.OUT, 'transcripts', `${label}.stderr`), run.stderr);

		// Shell commands by call id. A call a hook stopped before it ran (Claude Code answers it
		// with "PreToolUse:Bash hook error") breaks no rule: the rule checks read what ran.
		const calls = new Map();
		const stopped = new Set();
		// Each fold of the conversation, with the size of the context before and after it.
		const folds = [];
		let result;
		for (const line of (run.stdout ?? '').split('\n')) {
			if (!line.trim()) continue;
			let event;
			try {
				event = JSON.parse(line);
			} catch {
				continue;
			}
			if (event.type === 'result') result = event;
			if (event.type === 'system' && event.subtype === 'compact_boundary') {
				folds.push({
					trigger: event.compact_metadata?.trigger,
					tokensBefore: event.compact_metadata?.pre_tokens,
					tokensAfter: event.compact_metadata?.post_tokens
				});
			}
			for (const block of Array.isArray(event.message?.content) ? event.message.content : []) {
				if (event.type === 'assistant' && block.type === 'tool_use' && block.name === 'Bash') {
					calls.set(block.id, block.input?.command ?? '');
				}
				if (event.type === 'user' && block.type === 'tool_result' && block.is_error) {
					const text = typeof block.content === 'string' ? block.content : JSON.stringify(block.content ?? '');
					if (text.startsWith('PreToolUse:Bash hook error')) stopped.add(block.tool_use_id);
				}
			}
		}
		const commands = [...calls].filter(([id]) => !stopped.has(id)).map(([, command]) => command);
		const stoppedCommands = [...calls].filter(([id]) => stopped.has(id)).map(([, command]) => command);
		if (!result) {
			const reason = run.error ? String(run.error) : (run.stderr ?? '').slice(-600);
			throw new Error(`Claude Code gave no result for ${label}: ${reason}`);
		}
		return {
			sessionId: result.session_id,
			text: result.result ?? '',
			isError: Boolean(result.is_error),
			commands,
			stoppedCommands,
			folds,
			costUsd: result.total_cost_usd ?? 0,
			modelTurns: result.num_turns ?? 0,
			usage: result.usage ?? {},
			wallMs,
			// When the turn started: Besydr's activity log is matched to turns by time.
			startedAt
		};
	},

	// Folds the conversation into a summary, as a user does with `/compact` and as Claude Code
	// does by itself near its context limit.
	compact({ sessionId, label, tools }) {
		return this.runTurn({ prompt: '/compact', sessionId, label, tools });
	},

	// What Claude Code kept by itself between sessions (its memory files), without transcripts.
	saveState(tools) {
		const projects = join(tools.HOME, '.claude/projects');
		if (!existsSync(projects)) return;
		cpSync(projects, join(tools.OUT, 'claude-projects'), {
			recursive: true,
			filter: (path) => !path.endsWith('.jsonl')
		});
	}
};
