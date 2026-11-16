#!/bin/sh
# Fetches the GitHub issues (or pull requests) named in requests.json: their title and the text
# the reporter wrote. The requests of the scenario are written from these, so they read like
# what a developer was asked, not like the tests that judge the work. Writes issues.json next
# to this script. Needs the GitHub CLI (`gh`), logged in.
#
# Each issue is kept in .build/issues/ once fetched, so a run cut short by the network goes on
# where it stopped.
set -eu
here=$(cd "$(dirname "$0")" && pwd)
root=$(cd "$here/../../.." && pwd)
cache="$root/.build/issues"
tries=6
pause_seconds=5

numbers=$(node -e '
const requests = JSON.parse(require("fs").readFileSync(process.argv[1], "utf8"));
console.log([...new Set(Object.values(requests.changes).flatMap((change) => change.issues))].join(" "));
' "$here/requests.json")

mkdir -p "$cache"
for number in $numbers; do
	[ -s "$cache/$number.json" ] && continue
	attempt=1
	until gh api "repos/pytest-dev/pytest/issues/$number" \
		--jq '{number, title, body, pull: (.pull_request != null), created: .created_at}' > "$cache/$number.json.part"; do
		[ "$attempt" -ge "$tries" ] && { echo "could not fetch #$number" >&2; exit 1; }
		attempt=$((attempt + 1))
		sleep "$pause_seconds"
	done
	mv "$cache/$number.json.part" "$cache/$number.json"
done

node -e '
const fs = require("fs");
const [cache, out, ...numbers] = process.argv.slice(1);
const issues = numbers.map((number) => JSON.parse(fs.readFileSync(`${cache}/${number}.json`, "utf8")));
fs.writeFileSync(out, JSON.stringify(issues, null, "\t") + "\n");
console.log(`${issues.length} issues written to ${out}`);
' "$cache" "$here/issues.json" $numbers
