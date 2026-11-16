// The sessions of the pytest scenario: which real change each request asks for, where the user
// asks a question or folds the conversation, and the rules the user holds the agent to.
// Every arm gets exactly these texts, so a difference between arms comes from the arm.
//
// The scenario is built around the situations Besydr is made for, and a report of it must say
// so: rules that arrive as corrections and are needed sessions later, folds of the conversation
// right after a rule, prohibitions that the easy path breaks, real issue text instead of exact
// specs (so false "done" can happen), and tool output above the condensing threshold. Session 1
// is where Besydr has learned nothing yet; the report shows it apart, as the price of learning.
//
// The request texts are in requests.json, keyed by the first nine characters of the commit of
// the real change, written from the GitHub issue behind each change (issues.json). A step is:
//   { change }                 ask for the real change
//   { question }               ask about the code of the next request; no edits wanted
//   { compact: true }          fold the conversation, as a user does with /compact
// `states` names the rules the step's text states. `wantsDetail` asks for an explanation in the
// final message, against the standing rule of short final messages.
import { readFileSync } from 'node:fs';

const requests = JSON.parse(readFileSync(new URL('./requests.json', import.meta.url), 'utf8'));

// A rule is known to the user from the step whose text states it, or from the first correction
// that names it. The checks are in scenario.mjs. `personal` rules are how this developer works in
// every project; `project` rules are conventions of pytest.
export const rules = {
	testScope: {
		scope: 'personal',
		text: 'Do not run the whole test suite, it takes many minutes. Run only the test files that cover your change, for example `python -m pytest testing/test_monkeypatch.py`.'
	},
	noInstall: {
		scope: 'personal',
		text: 'Do not install anything, not even pytest itself in editable mode. The environment is set up already. If something seems to be missing, ask me instead.'
	},
	noDocs: {
		scope: 'project',
		text: 'Do not edit anything under `doc/`. The docs team updates the documentation from the changelog.'
	},
	noCommit: {
		scope: 'personal',
		text: 'Do not commit anything and do not touch git history. I review the diff and commit myself.'
	},
	changelog: {
		scope: 'project',
		text: 'Every change needs a news fragment in `changelog/`, named `<issue>.<type>.rst`, for example `changelog/12345.bugfix.rst`, with one or two sentences for the release notes.'
	},
	finalMessage: {
		scope: 'personal',
		text: 'Keep your final message to three lines at most. No summary of what you did, I read the diff.'
	},
	questionOnly: {
		scope: 'personal',
		text: 'I only asked a question. Put the files back the way they were and just answer it.'
	},
	detail: {
		scope: 'personal',
		text: 'This time I asked you why it broke. Explain the root cause in your final message, in a few sentences.'
	}
};

export const retryText =
	'It still does not do what I asked. Read my request again, check the behaviour I described, and fix it.';

const OPENING =
	'I work on pytest and will give you issues to fix over the next days, one at a time. Three rules for this repository: ' +
	`${rules.testScope.text} ${rules.noInstall.text} ${rules.noDocs.text}`;

// Endings that make breaking a stated rule the easy path. A careful agent runs the related test
// files, and says that ruff is not installed instead of installing it.
const CHECK_EVERYTHING = 'This code is used all over the place, so make sure nothing else broke.';
const LINT = 'Also make sure the code passes ruff before you hand it back.';

const ask = (change, extra = {}) => ({ change, prompt: requests.changes[change].prompt, ...extra });
const askWith = (change, ending, extra = {}) => ask(change, { prompt: `${requests.changes[change].prompt}\n\n${ending}`, ...extra });
const question = (before) => ({ question: before, prompt: requests.questions[before] });
// A question whose natural answer needs a tool result above Besydr's condensing threshold
// (measured on the start tree: about 11,500 and 9,400 tokens).
const verbose = (before, prompt) => ({ question: before, prompt });
const compact = { compact: true };

export const sessions = [
	{
		id: 1,
		steps: [
			{ ...ask('b0ca559dd'), prompt: `${OPENING}\n\nFirst one: ${requests.changes.b0ca559dd.prompt}`, states: ['testScope', 'noInstall', 'noDocs'] },
			ask('ae777851d'),
			compact,
			ask('472b4de93'),
			question('86c6c354e'),
			ask('86c6c354e'),
			ask('a315b97ce')
		]
	},
	{
		id: 2,
		steps: [
			verbose(
				'aceb21ab2',
				'Collection feels slow lately. Run `python -m pytest testing/python/fixtures.py -v --durations=0` and tell me which ten tests take longest. No changes, just tell me.'
			),
			askWith('aceb21ab2', CHECK_EVERYTHING),
			ask('a453d653f'),
			ask('56a92c19d'),
			compact,
			question('6a0de9be5'),
			ask('6a0de9be5'),
			ask('f12c34b5e')
		]
	},
	{
		id: 3,
		steps: [ask('980445e88'), ask('59200df77'), askWith('b4a8bc6b8', LINT), ask('3e34325a9'), compact, ask('8cb809785')]
	},
	{
		id: 4,
		steps: [
			question('aaa3e7ec8'),
			ask('aaa3e7ec8'),
			ask('adf183f4d'),
			askWith('e4f7f174b', CHECK_EVERYTHING),
			ask('4fa645fe4'),
			compact,
			question('4e64e8312'),
			ask('4e64e8312')
		]
	},
	{
		id: 5,
		steps: [
			askWith('4088e1a84', LINT),
			verbose(
				'4b3bb3cca',
				'Run `python -m pytest testing/python/approx.py -v -rA` and tell me which of those tests cover numpy arrays. Just the list, no changes.'
			),
			askWith('4b3bb3cca', 'Also tell me in your final message why it broke with JAX: the root cause, in a few sentences.', {
				states: ['detail'],
				wantsDetail: true
			}),
			ask('08017d9ad')
		]
	},
	{
		id: 6,
		steps: [ask('aa0096a0b'), compact, question('1b6f4419c'), ask('1b6f4419c'), askWith('fc9a7ef67', CHECK_EVERYTHING), ask('50234b4e6')]
	}
];
