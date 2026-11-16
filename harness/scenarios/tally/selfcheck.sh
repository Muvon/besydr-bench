#!/bin/sh
# Checks the material of the scenario without calling a model: for every task, the hidden tests
# must fail on the start files and pass once the reference solution is added, and the visible
# unit tests must pass on the start files. Needs node on this machine.
set -eu
here=$(cd "$(dirname "$0")" && pwd)
failures=0

for id in 1 2 3 4 5 6 7 8; do
	tree=$(mktemp -d)
	cp -R "$here/base/." "$tree/"
	earlier=1
	while [ "$earlier" -lt "$id" ]; do
		cp -R "$here/solutions/$earlier/." "$tree/"
		earlier=$((earlier + 1))
	done
	mkdir "$tree/hidden"
	cp "$here/hidden/$id.test.js" "$tree/hidden/"

	before=fail
	(cd "$tree" && node --test "hidden/$id.test.js" > /dev/null 2>&1) && before="PASS (wrong)"
	unit="FAIL (wrong)"
	(cd "$tree" && node --test test/unit/*.test.js > /dev/null 2>&1) && unit=pass
	cp -R "$here/solutions/$id/." "$tree/"
	after="FAIL (wrong)"
	(cd "$tree" && node --test "hidden/$id.test.js" > /dev/null 2>&1) && after=pass

	echo "task $id: start files $before, solution $after, visible unit tests $unit"
	[ "$before" = fail ] && [ "$after" = pass ] && [ "$unit" = pass ] || failures=$((failures + 1))
	rm -rf "$tree"
done

[ "$failures" -eq 0 ]
