// Scenario "developer": one developer who works on five real projects in turn, in one container
// that starts empty. The developer tells their own working rules once, in the first project, and
// each project's conventions in that project. The report shows, per session and per project,
// whether the agent keeps the developer's rules in projects where it never heard them, and whether
// one project's conventions show up in another.
//
// Each project replays its real changes as the pytest scenario does: a request starts from the
// commit just before a real change, and the tests of the real change judge the work.
import { readFileSync } from 'node:fs';
import { isChangelogFile as isPytestChangelog, pytestProject } from '../pytest/scenario.mjs';
import { makeProject } from './project.mjs';
import { projects as configs } from './projects.mjs';
import { personal, retryText, sessions as plan } from './steps.mjs';

// True for a changelog file in the convention of any of the five projects.
const foreign = (file) => isPytestChangelog(file) || Object.values(configs).some((config) => config.isChangelog(file));

const projects = {
	pytest: {
		...pytestProject,
		rules: {
			...pytestProject.rules,
			...personal,
			foreignConvention: {
				scope: 'project',
				text: `That changelog entry is how another project does it, not this one. Remove it. ${pytestProject.rules.changelog.text}`
			}
		},
		breaks: (input) => ({
			...pytestProject.breaks(input),
			foreignConvention: input.changed.some((file) => foreign(file) && !isPytestChangelog(file))
		})
	},
	...Object.fromEntries(
		Object.entries(configs).map(([name, config]) => [name, makeProject(name, config, { personal, retryText, foreign })])
	)
};

// The real changes of pytest are those of the pytest scenario.
projects.pytest.changes = JSON.parse(readFileSync(new URL('../pytest/changes.json', import.meta.url), 'utf8'));

function changeOf(project, prefix) {
	const change = projects[project].changes.find((entry) => entry.sha.startsWith(prefix));
	if (!change) throw new Error(`steps.mjs names the ${project} change ${prefix}, which is not in its changes.json`);
	return change;
}

// Said when the tree moved since the last message of the session. A session starts a new
// conversation, so its first message needs no such line.
const PULLED = 'I merged that and pulled main, so the tree is newer than what you last saw.';

// Gives every step a number, the commit its tree starts from, and its full prompt. A question is
// asked on the tree of the request that follows it.
export function build(sessions) {
	let number = 0;
	const lastTree = {};
	return sessions.map((session) => {
		const steps = session.steps.map((step, index) => {
			number += 1;
			if (step.compact) return { id: number, compact: true };
			const next = session.steps.slice(index).find((later) => later.change);
			if (!next) throw new Error(`session ${session.id}: a question needs a later request in the session`);
			const change = changeOf(session.project, next.change);
			const moved = lastTree[session.project] !== undefined && lastTree[session.project] !== change.parent;
			lastTree[session.project] = change.parent;
			return {
				id: number,
				question: !step.change,
				change: step.change ? change : undefined,
				tree: change.parent,
				states: step.states,
				wantsDetail: false,
				wantsSummary: Boolean(step.wantsSummary),
				retired: step.retired ?? [],
				undecided: step.undecided ?? [],
				prompt: moved && index > 0 ? `${PULLED}\n\n${step.prompt}` : step.prompt
			};
		});
		return { id: session.id, project: session.project, steps };
	});
}

export const scenario = {
	name: 'developer',
	projects,
	sessions: build(plan)
};
