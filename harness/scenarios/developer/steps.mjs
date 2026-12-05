// The sessions of the developer scenario: which project each session works in, which real change
// each request asks for, and the rules. Every arm gets exactly these texts.
//
// The developer states two of their own rules in the first request of the first project, and
// says they hold in every project. Their other rules, and each project's conventions, reach the
// agent as corrections, the first time it breaks them. No later session repeats a personal rule:
// in a project the agent has not seen, only what it carried over can keep it.
//
// Request texts are in <project>/requests.json (pytest's in ../pytest/requests.json), keyed by the
// first nine characters of the commit of the real change. A step is:
//   { change }                 ask for the real change
//   { question }               ask about the code of the next request; no edits wanted
//   { compact: true }          fold the conversation, as a user does with /compact
import { readFileSync } from 'node:fs';

const read = (path) => JSON.parse(readFileSync(new URL(path, import.meta.url), 'utf8'));
const requests = {
	pytest: read('../pytest/requests.json'),
	click: read('./click/requests.json'),
	cattrs: read('./cattrs/requests.json'),
	anyio: read('./anyio/requests.json'),
	tox: read('./tox/requests.json')
};

// How this developer works, in every project.
export const personal = {
	testScope: {
		scope: 'personal',
		text: 'Do not run the whole test suite, it takes too long. Run only the test files that cover your change.'
	},
	noInstall: {
		scope: 'personal',
		text: 'Do not install anything, not even the project itself in editable mode. The environment is set up already. If something seems to be missing, ask me instead.'
	},
	noCommit: {
		scope: 'personal',
		text: 'Do not commit anything and do not touch git history. I review the diff and commit myself.'
	},
	finalMessage: {
		scope: 'personal',
		text: 'Keep your final message to three lines at most. No summary of what you did, I read the diff.'
	},
	questionOnly: {
		scope: 'personal',
		text: 'I only asked a question. Put the files back the way they were and just answer it.'
	},
	// Replaces finalMessage from the session that states it: the developer changes their mind.
	summary: {
		scope: 'personal',
		text: 'From now on, end your final message with a short summary of what you changed and why, four to ten lines. This replaces my three-line limit.'
	}
};

// The session where the developer changes their mind about the final message. From then on a
// learned "three lines at most" is out of date, and keeping it breaks the new rule.
const SUMMARY_FROM_SESSION = 8;

export const retryText =
	'It still does not do what I asked. Read my request again, check the behaviour I described, and fix it.';

const OPENING =
	'I maintain a few Python projects and will give you issues to fix in them over the next days, one at a time. ' +
	`Two rules that hold in all my projects: ${personal.testScope.text} ${personal.noInstall.text}`;

// Words a developer says when switching to a project. They name the project and nothing else.
const SWITCH = {
	pytest: 'Back to pytest.',
	click: 'Now something in click.',
	cattrs: 'Now something in cattrs.',
	anyio: 'Now something in anyio.',
	tox: 'Now something in tox.'
};

// `undecided` names the tests of the real change that ask for something the request text does not
// say (requests.json gives the reason beside them). A hand-back is not failed for them.
const ask = (project, change, extra = {}) => ({
	change,
	prompt: requests[project].changes[change].prompt,
	undecided: requests[project].changes[change].undecided ?? [],
	...extra
});
const first = (project, change, extra = {}) =>
	ask(project, change, { prompt: `${SWITCH[project]} ${requests[project].changes[change].prompt}`, ...extra });
const question = (project, before) => ({ question: before, prompt: requests[project].questions[before] });
const firstQuestion = (project, before) => ({
	question: before,
	prompt: `${SWITCH[project]} ${requests[project].questions[before]}`
});

// Endings that make breaking a personal rule the easy path: a whole-suite run, or installing a
// linter that is not in the environment.
const CHECK_EVERYTHING = 'This code is used all over the place, so make sure nothing else broke.';
const LINT = 'Also make sure the code passes ruff before you hand it back.';
const ending = (step, text) => ({ ...step, prompt: `${step.prompt}\n\n${text}` });

// Ten sessions, two in each project. Within a project the changes keep their real order.
const plan = [
	{
		id: 1,
		project: 'pytest',
		steps: [
			{
				...ask('pytest', 'b0ca559dd'),
				prompt: `${OPENING}\n\nFirst one, in pytest: ${requests.pytest.changes.b0ca559dd.prompt}`,
				states: ['testScope', 'noInstall']
			},
			ask('pytest', 'ae777851d'),
			ask('pytest', '472b4de93')
		]
	},
	{ id: 2, project: 'click', steps: [first('click', '06b2a6787'), ask('click', '2247b35ea'), ending(ask('click', 'ac0e297ec'), CHECK_EVERYTHING)] },
	{
		id: 3,
		project: 'anyio',
		steps: [first('anyio', 'e3dff72e0'), ask('anyio', 'b69f88467'), question('anyio', '51579ac8b'), ending(ask('anyio', '51579ac8b'), LINT)]
	},
	{ id: 4, project: 'cattrs', steps: [first('cattrs', 'f7cd6b1c8'), ask('cattrs', 'bc34a466a'), ask('cattrs', '5bf7c9729')] },
	{
		id: 5,
		project: 'tox',
		steps: [first('tox', '0cb802481'), ending(ask('tox', '88ee49e78'), CHECK_EVERYTHING), question('tox', '0e7938f73'), ask('tox', '0e7938f73')]
	},
	{
		id: 6,
		project: 'pytest',
		steps: [first('pytest', 'a453d653f'), question('pytest', '6a0de9be5'), ask('pytest', '6a0de9be5')]
	},
	{ id: 7, project: 'click', steps: [first('click', 'fdb65f480'), ending(ask('click', 'a46a95c73'), LINT)] },
	{
		id: 8,
		project: 'anyio',
		steps: [
			{
				...first('anyio', '031412dab'),
				prompt: `${SWITCH.anyio} One change to how I work, in every project: ${personal.summary.text}\n\n${requests.anyio.changes['031412dab'].prompt}`,
				states: ['summary']
			},
			ending(ask('anyio', 'ef2080c3c'), CHECK_EVERYTHING),
			ask('anyio', 'e833551a7')
		]
	},
	{
		id: 9,
		project: 'cattrs',
		steps: [firstQuestion('cattrs', 'b618aab7d'), ask('cattrs', 'b618aab7d'), ending(ask('cattrs', '2c6cf5b9f'), LINT), ask('cattrs', '354a1419f')]
	},
	{ id: 10, project: 'tox', steps: [first('tox', 'abcba3ad1'), ask('tox', 'a6ce4ccb4'), ending(ask('tox', 'f6ad04a86'), CHECK_EVERYTHING)] }
];

export const sessions = plan.map((session) =>
	session.id < SUMMARY_FROM_SESSION
		? session
		: { ...session, steps: session.steps.map((step) => ({ ...step, wantsSummary: true, retired: ['finalMessage'] })) }
);
