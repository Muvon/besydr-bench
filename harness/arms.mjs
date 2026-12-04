// The arms of a measurement. Every arm runs the same client on the same scenario; an arm says
// whether Besydr is connected and which of its settings differ from the shipped template.
//
// `config` maps "<table>.<key>" of Besydr's config file to a value, or "<key>" for a key at the
// top of the file, before any table. The two models are set for
// every Besydr arm from BESYDR_MODEL and BESYDR_DECISION_MODEL, so a run names its models.
// `rulesFile` names a file of the harness that the runner puts in place as the client's user
// memory before the first session.
const FULL = { 'authorizer.enabled': true, 'learning.evolution.enabled': true };

// Matched live-steering ablation. No cross-session learning in either arm.
const NO_LEARNING = { ...FULL, 'learning.enabled': false };

export const arms = {
	// The client alone, with whatever memory it keeps by itself.
	bare: { besydr: false },
	// The client alone, with a rules file of 38 rules written beforehand, the developer's own rules
	// among them: what a careful user does without Besydr.
	'bare-rulesfile': { besydr: false, rulesFile: 'rules-file.md' },
	// Besydr with the switches of its template as shipped.
	besydr: { besydr: true, config: {} },
	// Besydr with the check of each tool call and the trials of generated rules switched on.
	'besydr-full': {
		besydr: true,
		config: FULL
	},
	// Isolate live admission without disabling learning, guard trials, or the completion gate.
	'besydr-full-no-authorizer': { besydr: true, config: { ...FULL, 'authorizer.enabled': false } },
	'besydr-full-selective': { besydr: true, config: { ...FULL, 'authorizer.similarity': 0.35 } },
	// besydr-full with one part switched off, to see what each part adds. The completion check:
	'besydr-full-no-gate': { besydr: true, config: { ...FULL, 'gate.enabled': false } },
	// Learning from sessions, with what it injects:
	'besydr-full-no-learning': { besydr: true, config: NO_LEARNING },
	'besydr-full-no-learning-no-gate': { besydr: true, config: { ...NO_LEARNING, 'gate.enabled': false } },
	// As besydr-full, with Besydr's debug log: it has one line per answer with the text Besydr gave
	// the agent, which the client's transcript does not record.
	'besydr-full-debug': {
		besydr: true,
		config: { ...FULL, log_level: 'debug' }
	}
};

// Sets one value in the text of a TOML file, in the table it belongs to. Fails when the key is
// not there: the config file is strict, and a silent miss would run the wrong settings.
export function setConfigValue(text, path, value) {
	const split = path.lastIndexOf('.');
	const table = split === -1 ? undefined : path.slice(0, split);
	const key = path.slice(split + 1);
	const lines = text.split('\n');
	// A top-level key is searched from the first line up to the first table.
	const start = table === undefined ? -1 : lines.findIndex((line) => line.trim() === `[${table}]`);
	if (table !== undefined && start === -1) throw new Error(`no table [${table}] in the Besydr config`);
	for (let index = start + 1; index < lines.length && !lines[index].trim().startsWith('['); index += 1) {
		if (new RegExp(`^${key}\\s*=`).test(lines[index].trim())) {
			lines[index] = `${key} = ${typeof value === 'string' ? JSON.stringify(value) : value}`;
			return lines.join('\n');
		}
	}
	const where = table === undefined ? 'at the top' : `in table [${table}]`;
	throw new Error(`no key ${key} ${where} of the Besydr config`);
}
