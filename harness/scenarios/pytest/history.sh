#!/bin/sh
# Lists the changes of pytest's main branch that can serve as requests: each one touches the
# source, the tests and adds a changelog file. Writes candidates.json next to this script.
#
#   harness/scenarios/pytest/history.sh [since]     since defaults to 2026-09-01
#
# Only changes made after the model's training cutoff are useful: the model cannot have read
# them. The repository is cloned once into .build/pytest.git and fetched on later runs.
set -eu
here=$(cd "$(dirname "$0")" && pwd)
root=$(cd "$here/../../.." && pwd)
mirror="$root/.build/pytest.git"
since=${1:-2026-09-01}

if [ -d "$mirror" ]; then
	git --git-dir="$mirror" fetch --quiet origin '+refs/heads/main:refs/heads/main' ||
		echo "could not reach GitHub; using the clone as it is" >&2
else
	mkdir -p "$root/.build"
	git clone --bare --quiet https://github.com/pytest-dev/pytest.git "$mirror"
fi

node "$here/history.mjs" "$mirror" "$since" > "$here/candidates.json"
node -e 'const list = JSON.parse(require("fs").readFileSync(process.argv[1], "utf8")); console.log(`${list.length} candidates written`);' "$here/candidates.json"
