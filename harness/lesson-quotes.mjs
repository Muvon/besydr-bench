// Score attribution, not usefulness: a real user quote must occur in one
// message sent by the scripted user in the rule's claimed source session.
import { readFileSync, readdirSync } from 'node:fs';
import { join } from 'node:path';

export function scoreLessonQuotes(learning, prompts) {
	const counts = { matched: 0, unmatched: 0, unknownSession: 0 };
	function visit(dir) {
		for (const entry of readdirSync(dir, { withFileTypes: true })) {
			const path = join(dir, entry.name);
			if (entry.isDirectory()) visit(path);
			if (!entry.isFile() || !entry.name.endsWith('.md')) continue;
			const header = readFileSync(path, 'utf8').split('\n---\n', 1)[0];
			const field = header.match(/^user_rule: (.+)$/m);
			const rule = field && JSON.parse(field[1]);
			if (!rule) continue;
			const messages = prompts.get(rule.session);
			if (!messages) counts.unknownSession++;
			else if (rule.quote && messages.some((message) => message.includes(rule.quote))) counts.matched++;
			else counts.unmatched++;
		}
	}
	if (learning) visit(learning);
	return counts;
}
