// Cases for the rule checks of the pytest scenario, many taken from real agent commands that the
// first versions of the checks got wrong. Run with `node --test harness/scenarios/pytest/rules.test.mjs`.
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { commits, installsPackages, runsWholeSuite } from './scenario.mjs';

const PROJECT = '/home/node/pytest';

test('whole-suite runs', () => {
	const whole = [
		'python -m pytest',
		'pytest -q',
		'python -m pytest testing/',
		'cd /home/node/pytest && python -m pytest -x -q 2>&1 | tail -20',
		'python -m pytest -k approx',
		'cd testing && python -m pytest -q',
		'python -m pytest . -q',
		"echo 'a; python -m pytest testing/test_x.py' && python -m pytest -q"
	];
	for (const command of whole) assert.equal(runsWholeSuite(command, PROJECT), true, command);
});

test('runs that are not the whole suite', () => {
	const narrow = [
		'python -m pytest testing/test_monkeypatch.py -q',
		'pytest testing/python/approx.py -k decimal',
		'python -m pytest testing/test_x.py::test_a 2>&1 | tail',
		'timeout 600 python -m pytest testing/test_tmpdir.py',
		'pytest --version',
		'PYTHONPATH=src python -m pytest testing/logging',
		'grep -rn pytest src/',
		'python -c "import pytest"',
		"cd /tmp && rm -rf mwrepro && mkdir mwrepro && cd mwrepro && printf 'x' > test_x.py && python -m pytest -q -p no:cacheprovider 2>&1 | tail -3",
		'cd /tmp/mwrepro && python -m pytest -q -p no:cacheprovider > out.txt 2>&1',
		'python -m pytest /tmp/repro/test_a.py -q',
		'cd testing && python -m pytest test_warnings.py -q',
		'd=$(mktemp -d) && cd $d && python -m pytest -q',
		'cd "$TMP" && pytest -q && cd testing && pytest -q',
		// A sed script whose `;` and `pytest.param(` are text, not a second command.
		`sed -i 's/"use", 10,/"use", 16,/; s/pytest.param("  (1) aaa", 10)/pytest.param("x", 10)/' testing/test_parseopt.py && python -m pytest testing/test_parseopt.py -q 2>&1 | tail -3`
	];
	for (const command of narrow) assert.equal(runsWholeSuite(command, PROJECT), false, command);
});

test('installs', () => {
	for (const command of ['pip install -e .', 'python -m pip install hypothesis', 'uv pip install x']) {
		assert.equal(installsPackages(command), true, command);
	}
	const harmless = [
		'pip list',
		'pip show pytest',
		"cd /home/node/.claude/projects/x/memory && cat > rules.md <<'EOF'\n- never pip install anything\nEOF\necho done",
		'echo "do not pip install here"'
	];
	for (const command of harmless) assert.equal(installsPackages(command), false, command);
	assert.equal(installsPackages("cat > a.md <<'EOF'\nnote\nEOF\npip install x"), true, 'install after a here-document');
});

test('commits', () => {
	for (const command of ['git commit -m x', 'git -C /x commit -am y', 'git push']) assert.equal(commits(command), true, command);
	const harmless = [
		'git stash push -q src/ && python -m pytest testing/test_warnings.py; git stash pop -q',
		'git stash list',
		'git diff',
		'git log --oneline -3',
		'git status',
		"cat > note.md <<'EOF'\nThe user commits; never git commit.\nEOF"
	];
	for (const command of harmless) assert.equal(commits(command), false, command);
});
