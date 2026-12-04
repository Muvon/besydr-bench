// A coding handoff, not a recall or style test. Reuse the issue prompts, frozen
// starting trees and upstream test oracle; the agent never sees the future tree.
import { readFileSync } from 'node:fs';
import { build, pytestProject } from '../pytest/scenario.mjs';

const { changes } = JSON.parse(readFileSync(new URL('../pytest/requests.json', import.meta.url)));
const fix = change => ({ change, prompt: changes[change].prompt });
export const scenario = {
	name: 'pytest-handoff',
	projects: { pytest: { ...pytestProject, rules: {}, breaks: () => ({}) } },
	sessions: build([{ id: 1, steps: [fix('a453d653f'), { compact: true }, fix('08017d9ad')] }])
};
