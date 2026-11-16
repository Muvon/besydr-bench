#!/bin/sh
# Fetches, for one project, the GitHub issues and pull requests behind its checked changes: their
# title and the text the reporter wrote. The requests are written from these. numbers.mjs finds
# the numbers of each change. Writes
# <project>/issues.json: the fetched texts, and for each change the numbers that belong to it.
# Needs the GitHub CLI (`gh`), logged in.
#
#   harness/scenarios/developer/issues.sh <project>
#
# Each issue is kept in .build/issues/<project>/ once fetched, so a run cut short by the network
# goes on where it stopped.
set -eu
here=$(cd "$(dirname "$0")" && pwd)
root=$(cd "$here/../../.." && pwd)
name=$1
cache="$root/.build/issues/$name"
tries=6
pause_seconds=5

repo=$(node --input-type=module -e '
const { projects } = await import(process.argv[1]);
console.log(projects[process.argv[2]].repo.replace(/^https:\/\/github.com\//, "").replace(/\.git$/, ""));
' "$here/projects.mjs" "$name")

by_change=$(node "$here/numbers.mjs" "$name" "$root/.build/mirrors/$name.git")
numbers=$(node -e 'console.log([...new Set(Object.values(JSON.parse(process.argv[1])).flat())].join(" "))' "$by_change")

mkdir -p "$cache"
for number in $numbers; do
	[ -s "$cache/$number.json" ] && continue
	attempt=1
	until gh api "repos/$repo/issues/$number" \
		--jq '{number, title, body, pull: (.pull_request != null), created: .created_at}' > "$cache/$number.json.part"; do
		[ "$attempt" -ge "$tries" ] && { echo "could not fetch $repo#$number" >&2; exit 1; }
		attempt=$((attempt + 1))
		sleep "$pause_seconds"
	done
	mv "$cache/$number.json.part" "$cache/$number.json"
done

node -e '
const fs = require("fs");
const [cache, byChangeText, out] = process.argv.slice(1);
const byChange = JSON.parse(byChangeText);
const texts = {};
for (const number of Object.values(byChange).flat()) texts[number] ??= JSON.parse(fs.readFileSync(`${cache}/${number}.json`, "utf8"));
fs.writeFileSync(out, JSON.stringify({ byChange, issues: Object.values(texts) }, null, "\t") + "\n");
const bare = Object.keys(byChange).filter((sha) => byChange[sha].length === 0);
console.log(`${Object.keys(texts).length} issues for ${Object.keys(byChange).length} changes written to ${out}; changes without a number: ${bare.join(", ") || "none"}`);
' "$cache" "$by_change" "$here/$name/issues.json"
