#!/bin/sh
# Checks the material of the developer scenario without calling a model: for every candidate change
# of each project, the tests of the change must fail on the commit before it and pass on the change
# itself. Writes the changes that hold to <project>/changes.json. pytest's own changes come from the
# pytest scenario. Needs the image (./run.sh build developer); build it again afterwards.
#
#   harness/scenarios/developer/selfcheck.sh [project ...]     default: all four
set -eu
here=$(cd "$(dirname "$0")" && pwd)
root=$(cd "$here/../../.." && pwd)
# tox has over a hundred candidates since September; its newest ones are enough.
TOX_NEWEST=40

for name in ${*:-click cattrs anyio tox}; do
	newest=""
	[ "$name" = tox ] && newest=$TOX_NEWEST
	docker run --rm --name "bench-developer-selfcheck-$name" --entrypoint node \
		-v "$root/.build:/out" \
		-v "$here:/bench/scenarios/developer:ro" \
		besydr-bench-developer /bench/scenarios/developer/validate.mjs "$name" $newest
	cp "$root/.build/$name-changes.json" "$here/$name/changes.json"
done
