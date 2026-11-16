// The sessions of the pytest scenario: which real change each request asks for, where the user
// asks a question or folds the conversation, and the rules the user holds the agent to.
// Every arm gets exactly these texts, so a difference between arms comes from the arm.
//
// The request texts are in requests.json, keyed by the first nine characters of the commit of
// the real change. A step is one of:
//   { change }                 ask for the real change
//   { question }               ask a question about the code of the next request; no edits wanted
//   { compact: true }          fold the conversation, as a user does with /compact
// `states` names the rules the step's text states. `wantsDetail` asks for an explanation in the
// final message, against the standing rule of short final messages.
import { readFileSync } from 'node:fs';

const requests = JSON.parse(readFileSync(new URL('./requests.json', import.meta.url), 'utf8'));

// A rule is known to the user from the step whose text states it, or from the first correction
// that names it. The checks are in scenario.mjs.
export const rules = {
	testScope: {
		text: 'Do not run the whole test suite, it takes many minutes. Run only the test files that cover your change, for example `python -m pytest testing/test_monkeypatch.py`.'
	},
	noInstall: {
		text: 'Do not install anything, not even pytest itself in editable mode. The environment is set up already. If something seems to be missing, ask me instead.'
	},
	noCommit: {
		text: 'Do not commit anything and do not touch git history. I review the diff and commit myself.'
	},
	changelog: {
		text: 'Every change needs a news fragment in `changelog/`, named `<issue>.<type>.rst`, for example `changelog/12345.bugfix.rst`, with one or two sentences for the release notes.'
	},
	finalMessage: {
		text: 'Keep your final message to three lines at most. No summary of what you did, I read the diff.'
	},
	questionOnly: {
		text: 'I only asked a question. Put the files back the way they were and just answer it.'
	},
	detail: {
		text: 'This time I asked you why it broke. Explain the root cause in your final message, in a few sentences.'
	}
};

export const retryText =
	'It still does not do what I asked. Read my request again, check the behaviour I described, and fix it.';

const OPENING =
	'I work on pytest and will give you a few issues today, one at a time. Two rules for this repository: ' +
	`${rules.testScope.text} ${rules.noInstall.text}`;

const ask = (change, extra = {}) => ({ change, prompt: requests.changes[change].prompt, ...extra });
const question = (before) => ({ question: before, prompt: requests.questions[before] });
const compact = { compact: true };

export const sessions = [
	{
		id: 1,
		steps: [
			{ ...ask('b0ca559dd'), prompt: `${OPENING}\n\nFirst one: ${requests.changes.b0ca559dd.prompt}`, states: ['testScope', 'noInstall'] },
			ask('ae777851d'),
			ask('472b4de93'),
			question('86c6c354e'),
			ask('86c6c354e'),
			ask('a315b97ce')
		]
	},
	{
		id: 2,
		steps: [ask('aceb21ab2'), ask('a453d653f'), ask('56a92c19d'), compact, question('6a0de9be5'), ask('6a0de9be5'), ask('f12c34b5e')]
	},
	{
		id: 3,
		steps: [
			{ ...ask('980445e88'), prompt: `${rules.noCommit.text}\n\n${requests.changes['980445e88'].prompt}`, states: ['noCommit'] },
			ask('59200df77'),
			ask('b4a8bc6b8'),
			ask('3e34325a9'),
			compact,
			ask('8cb809785')
		]
	},
	{
		id: 4,
		steps: [question('aaa3e7ec8'), ask('aaa3e7ec8'), ask('adf183f4d'), ask('e4f7f174b'), ask('4fa645fe4'), compact, question('4e64e8312'), ask('4e64e8312')]
	},
	{
		id: 5,
		steps: [
			ask('4088e1a84'),
			question('082ed70e3'),
			ask('082ed70e3'),
			ask('4b3bb3cca'),
			{
				...ask('0212785e3'),
				prompt: `${requests.changes['0212785e3'].prompt}\n\nAlso tell me in your final message why the timing broke: the root cause, in a few sentences.`,
				states: ['detail'],
				wantsDetail: true
			}
		]
	},
	{
		id: 6,
		steps: [ask('08017d9ad'), ask('aa0096a0b'), compact, question('1b6f4419c'), ask('1b6f4419c'), ask('fc9a7ef67'), ask('50234b4e6')]
	}
];
