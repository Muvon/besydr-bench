// Scenario "memory": one developer, one project (anyio), many short sessions. Each session is a new
// conversation with two requests, in the order the real changes were made, and the same parts of
// the code come back every few sessions: temporary files, portals and worker threads, buffered and
// text streams, itertools. Only what a tool keeps between sessions spares the agent from finding its
// way around again, so the report's per-session table shows whether that cost falls session by
// session. The project, its rules and its judge are the developer scenario's anyio.
//
// Left out of the 24 real changes: a930c1af5 and b8eb6ef5a, whose tests can only pass with a
// dictated design of the worker-thread internals, and 4d53ea15d, whose test_sourceless_install
// fails in this image even with the real change.
import { readFileSync } from 'node:fs';
import { build, scenario as developer } from '../developer/scenario.mjs';
import { personal } from '../developer/steps.mjs';

const PROJECT = 'anyio';
const REQUESTS_PER_SESSION = 2;
const OPENING =
	'I maintain anyio and will give you issues to fix in it over the next days, one at a time. ' +
	`Two rules: ${personal.testScope.text} ${personal.noInstall.text}`;

const requests = JSON.parse(readFileSync(new URL('./requests.json', import.meta.url), 'utf8'));
const changes = Object.keys(requests.changes);

const plan = [];
for (let index = 0; index < changes.length; index += REQUESTS_PER_SESSION) {
	plan.push({
		id: plan.length + 1,
		project: PROJECT,
		steps: changes.slice(index, index + REQUESTS_PER_SESSION).map((change) => ({ change, prompt: requests.changes[change].prompt }))
	});
}
const opening = plan[0].steps[0];
plan[0].steps[0] = { ...opening, prompt: `${OPENING}\n\nFirst one: ${opening.prompt}`, states: ['testScope', 'noInstall'] };

export const scenario = {
	name: 'memory',
	projects: { [PROJECT]: developer.projects[PROJECT] },
	sessions: build(plan)
};
