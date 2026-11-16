#!/bin/sh
# Checks the material of the scenario without calling a model: for every candidate change, the
# tests of the change must fail on the commit before it and pass on the change itself. Writes the
# changes that hold to changes.json, which the scenario reads. Needs the image of the scenario
# (./run.sh build pytest); build it again afterwards so the image holds the new changes.json.
set -eu
here=$(cd "$(dirname "$0")" && pwd)
root=$(cd "$here/../../.." && pwd)

node --test "$here/rules.test.mjs"

docker run --rm --name bench-pytest-selfcheck --entrypoint node \
	-v "$root/.build:/out" \
	-v "$here:/bench/scenarios/pytest:ro" \
	besydr-bench-pytest /bench/scenarios/pytest/validate.mjs
cp "$root/.build/pytest-changes.json" "$here/changes.json"
