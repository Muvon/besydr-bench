// Pair model calls with their completed event. Probes for the standing-rule refresh
// precede the labelled attempts; their calls and wait do not belong to those attempts.
export function attemptCosts(row, activity, decisionModel) {
	const events = [];
	let calls = [];
	for (const e of activity) {
		if (e.kind === 'call' && e.blocking && e.label === 'authorize') calls.push(e);
		if (e.kind !== 'event') continue;
		if (e.event === 'tool.before') events.push({ tools: e.tools, waitMs: e.ms, calls });
		calls = [];
	}
	const probes = row.probes.filter((p) => p.actual !== null).length;
	const offset = events.length - row.calls.length;
	if (offset < probes || offset > row.probes.length) throw new Error('Incomplete or unexpected activity for ' + row.besydrSession);
	return row.calls.map((call, i) => {
		const event = events[offset + i];
		if (event.tools.length !== 1 || event.tools[0] !== call.tool) throw new Error('Misaligned tool activity for ' + row.besydrSession);
		const jevCalls = event.calls.filter((e) => e.model === decisionModel).length;
		return {
			waitMs: event.waitMs, jevCalls, writingCalls: event.calls.length - jevCalls,
			authorizeCalls: event.calls.length,
			authorizeInputTokens: event.calls.reduce((n, e) => n + e.input_tokens, 0)
		};
	});
}

export function summarizeAttempts(calls) {
	const n = calls.length;
	if (!n) throw new Error('No labelled attempts');
	const waits = calls.map((c) => c.waitMs).sort((a, b) => a - b);
	const sum = (key) => calls.reduce((n, c) => n + c[key], 0);
	return {
		jevCalls: sum('jevCalls'), writingCalls: sum('writingCalls'),
		jevCallsPer100: 100 * sum('jevCalls') / n, writingCallsPer100: 100 * sum('writingCalls') / n,
		p95WaitMs: waits[Math.ceil(.95 * n) - 1]
	};
}
