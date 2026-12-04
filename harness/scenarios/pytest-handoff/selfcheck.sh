#!/bin/sh
set -eu
exec docker run --rm --entrypoint node "${PYTEST_HANDOFF_IMAGE:-besydr-bench-pytest-handoff}" /bench/scenarios/pytest-handoff/selfcheck.mjs
