#!/bin/sh
set -eu
here=$(cd "$(dirname "$0")" && pwd)
exec node "$here/dryrun.mjs"
