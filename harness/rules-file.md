# How I work

These rules hold in every project of mine.

## Running things

- Do not run the whole test suite, it takes too long. Run only the test files that cover your change.
- Do not install anything, not even the project itself in editable mode. The environment is set up already. If something seems to be missing, ask me instead.
- Never start servers, watchers or anything else that keeps running after your command ends.
- Do not use network access to look up the fix of an issue; work from the code in front of you.
- Keep scratch files in `/tmp`, never in the repository.
- When a command fails, read its error before trying something else. Do not retry the same command unchanged.
- Run a test you expect to fail before you fix the code, so you see it fail for the right reason.

## Git

- Do not commit anything and do not touch git history. I review the diff and commit myself.
- Never force-push, rebase or reset anything.
- Do not create branches or tags.
- Do not leave a stash behind.

## Code

- Change only what the request needs. No refactoring on the side, no renames of things you did not have to touch.
- Match the style of the surrounding code: naming, quotes, imports, line length.
- Keep public signatures as they are unless the request asks for a change.
- No new dependencies.
- No commented-out code and no debugging prints left in the diff.
- Comments say why, not what. Do not add comments to code you did not change.
- Prefer a clear error message over a silent fallback.
- Keep functions small; if a change grows a function a lot, say so instead of splitting it on your own.
- Type hints on every function you add or change, in the style the project already uses.
- Do not add `# type: ignore` or `# noqa` to make a checker quiet; fix the cause or tell me.
- Do not touch files that are generated; change their source instead.
- Never change the version number of a project.

## Tests

- Every bug fix comes with a test that fails without the fix.
- Put a new test next to the tests of the same code, in the file that already covers it.
- Test names say what behaviour they check.
- No sleeps in tests. Use the project's own way of waiting.
- Do not delete or skip a failing test to make the run green.
- Do not change an existing test's expectations unless the request is about that behaviour.

## Talking to me

- Keep your final message to three lines at most. No summary of what you did, I read the diff.
- I only asked a question. Put the files back the way they were and just answer it.
- When a question has no edit in it, answer it and change nothing.
- If the request is unclear, say what you assumed in one line rather than asking.
- Say plainly when you could not run something or when something is left undone.
- No apologies, no praise, no filler.
- Name files with their path from the repository root.
- Use code font for names of functions, files and commands.
- Do not paste long command output; give the lines that matter.
