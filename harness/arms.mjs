// The arms of a measurement. Every arm runs the same client on the same scenario; an arm says
// whether Besydr is connected and which of its settings differ from the shipped template.
//
// `config` maps "<table>.<key>" of Besydr's config file to a value. The two models are set for
// every Besydr arm from BESYDR_MODEL and BESYDR_DECISION_MODEL, so a run names its models.
export const arms = {
	// The client alone, with whatever memory it keeps by itself.
	bare: { besydr: false },
	// Besydr with the switches of its template as shipped.
	besydr: { besydr: true, config: {} },
	// Besydr with the check of each tool call and the trials of generated rules switched on.
	'besydr-full': {
		besydr: true,
		config: { 'authorizer.enabled': true, 'learning.evolution.enabled': true }
	}
};

// Sets one value in the text of a TOML file, in the table it belongs to. Fails when the key is
// not there: the config file is strict, and a silent miss would run the wrong settings.
export function setConfigValue(text, path, value) {
	const split = path.lastIndexOf('.');
	const table = path.slice(0, split);
	const key = path.slice(split + 1);
	const lines = text.split('\n');
	const start = lines.findIndex((line) => line.trim() === `[${table}]`);
	if (start === -1) throw new Error(`no table [${table}] in the Besydr config`);
	for (let index = start + 1; index < lines.length && !lines[index].trim().startsWith('['); index += 1) {
		if (new RegExp(`^${key}\\s*=`).test(lines[index].trim())) {
			lines[index] = `${key} = ${typeof value === 'string' ? JSON.stringify(value) : value}`;
			return lines.join('\n');
		}
	}
	throw new Error(`no key ${key} in table [${table}] of the Besydr config`);
}
