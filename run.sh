#!/bin/sh
# Measures a coding agent with and without Besydr. Each sequence runs in its own container.
#
#   ./run.sh build [scenario]            export the Besydr source, build the base image and,
#                                        if the scenario has a Dockerfile, its image after
#                                        the scenario images it builds on.
#                                        BESYDR_REF picks the commit (default HEAD); a
#                                        `git stash create` id builds uncommitted work
#   ./run.sh selfcheck <scenario>        check the scenario's material without calling a model
#   ./run.sh authorize-eval <label>     measure Besydr on scripted Claude hooks
#   ./run.sh seq <scenario> <arm> <run>  run one sequence; <run> is a label for the result folder
#   ./run.sh rounds <scenario> <count> <arm> [<arm> ...]
#                                        run <count> rounds; the arms of a round run side by side.
#                                        LABEL=x names the runs x1, x2, ... instead of 1, 2, ...
#   ./run.sh report <scenario> [<regex>] print the table from results/<scenario>/, only the result
#                                        folders whose name matches <regex> if given
#   ./run.sh report <scenario> --pair <baseline-folder> <candidate-folder>
#
# Arms are listed in harness/arms.mjs. CLIENT picks claude, codex or octomind. CLAUDE_MODEL,
# CODEX_MODEL and OCTOMIND_MODEL set their models (defaults below).
# SESSIONS=1,2 and MAX_STEPS=2 shorten a sequence for a trial run.
#
# Claude Code runs on the subscription this machine is logged in with. Each run copies the
# access token of that login into the container, without the refresh token, so a container
# can never rotate the login and sign this machine out. A run needs the token valid for
# MIN_TOKEN_MINUTES more; using Claude Code on this machine renews it.
# Octomind cannot renew its access token in the container. Set MIN_TOKEN_MINUTES to cover
# the whole sequence, with five extra minutes before Octomind tries to refresh. Its token
# lasts about an hour, so only sequences shorter than that can run.
# The keys of Besydr's two models are read from the environment. All secrets are passed to the
# container by name and never printed.
set -eu
cd "$(dirname "$0")"

MIN_TOKEN_MINUTES=${MIN_TOKEN_MINUTES:-90}

# Prints the access part of this machine's login of the client as JSON, or fails.
host_login() {
	if [ "$CLIENT" = codex ]; then
		node harness/clients/codex-login.mjs "$MIN_TOKEN_MINUTES" < "$HOME/.codex/auth.json"
		return
	fi
	if [ "$CLIENT" = octomind ]; then
		if [ "$(uname)" = Darwin ]; then
			config_dir="$HOME/Library/Application Support"
		else
			config_dir=${XDG_CONFIG_HOME:-"$HOME/.config"}
		fi
		node harness/clients/octomind-login.mjs "$MIN_TOKEN_MINUTES" < "$config_dir/octolib/chatgpt/auth.json"
		return
	fi
	if [ "$(uname)" = Darwin ]; then
		security find-generic-password -s 'Claude Code-credentials' -w
	else
		cat "$HOME/.claude/.credentials.json"
	fi | node harness/clients/claude-login.mjs "$MIN_TOKEN_MINUTES"
}

BASE_IMAGE=besydr-bench
BESYDR_REPO=${BESYDR_REPO:-../besydr}
CLIENT=${CLIENT:-claude}
CLAUDE_MODEL=${CLAUDE_MODEL:-claude-opus-5-6}
CODEX_MODEL=${CODEX_MODEL:-gpt-6.3-astra}
OCTOMIND_MODEL=${OCTOMIND_MODEL:-chatgpt:gpt-6.2-sol}
# Besydr's two models. The defaults are the ones in the local Besydr config of this machine.
BESYDR_MODEL=${BESYDR_MODEL:-isoquant:deepseek-v4.1-flash-1017-fast}
BESYDR_DECISION_MODEL=${BESYDR_DECISION_MODEL:-typesafe:jev-latest}
# Output cap of Besydr's text model. The template's 8192 left the completion check without an
# answer, because the model spent it on reasoning.
BESYDR_MAX_TOKENS=${BESYDR_MAX_TOKENS:-32768}

# BENCH_IMAGE runs a sequence on another image than the one last built, so two Besydr builds
# can be measured side by side under the same load.
image_of() {
	if [ -n "${BENCH_IMAGE:-}" ]; then echo "$BENCH_IMAGE"; return; fi
	if [ -f "harness/scenarios/$1/Dockerfile" ]; then echo "$BASE_IMAGE-$1"; else echo "$BASE_IMAGE"; fi
}

run_sequence() {
	scenario=$1
	arm=$2
	run=$3
	out="$PWD/results/$scenario/$arm-$run"
	case "$CLIENT" in
		codex) login_var=CODEX_LOGIN ;;
		octomind) login_var=OCTOMIND_LOGIN ;;
		*) login_var=CLAUDE_LOGIN ;;
	esac
	login=$(host_login)
	export "$login_var=$login"
	mkdir -p "$out"
	keys=""
	case "$arm" in
	bare*) ;;
	*) keys="-e ISOQUANT_API_KEY -e TYPESAFE_API_KEY -e OCTOHUB_API_KEY -e OPENROUTER_API_KEY" ;;
	esac
	# shellcheck disable=SC2086
	docker run --rm --name "bench-$scenario-$arm-$run" \
		-e "$login_var" $keys \
		-e SCENARIO="$scenario" -e CLIENT="$CLIENT" -e ARM="$arm" -e RUN="$run" \
		-e SESSIONS="${SESSIONS:-}" -e MAX_STEPS="${MAX_STEPS:-}" \
		-e CLAUDE_MODEL="$CLAUDE_MODEL" -e CODEX_MODEL="$CODEX_MODEL" -e OCTOMIND_MODEL="$OCTOMIND_MODEL" \
		-e BESYDR_MODEL="$BESYDR_MODEL" -e BESYDR_DECISION_MODEL="$BESYDR_DECISION_MODEL" \
		-e BESYDR_MAX_TOKENS="$BESYDR_MAX_TOKENS" \
		-e BESYDR_COMMIT="$(cat .build/besydr-commit)" \
		-v "$out:/out" \
		"$(image_of "$scenario")"
}

# Builds the image of a scenario after the scenario image it starts from. Without that order
# the image keeps the Besydr and the harness of the last time its parent was built.
build_scenario() {
	[ -f "harness/scenarios/$1/Dockerfile" ] || return 0
	parent=$(sed -n "s/^FROM $BASE_IMAGE-//p" "harness/scenarios/$1/Dockerfile")
	if [ -n "$parent" ] && [ "$parent" != tools ]; then
		build_scenario "$parent"
	fi
	docker build -t "$BASE_IMAGE-$1" -f "harness/scenarios/$1/Dockerfile" .
}

case "${1:-}" in
build)
	rm -rf .build/besydr-src
	mkdir -p .build/besydr-src
	git -C "$BESYDR_REPO" archive "${BESYDR_REF:-HEAD}" | tar -x -C .build/besydr-src
	git -C "$BESYDR_REPO" rev-parse "${BESYDR_REF:-HEAD}" > .build/besydr-commit
	docker build --target tools -t "$BASE_IMAGE-tools" .
	docker build -t "$BASE_IMAGE" .
	if [ -n "${2:-}" ]; then
		build_scenario "$2"
	fi
	;;
selfcheck)
	sh "harness/scenarios/$2/selfcheck.sh"
	;;
authorize-eval)
	label=${2:?usage: ./run.sh authorize-eval <label>}
	case "$label" in
		[!a-zA-Z0-9]*|*[!a-zA-Z0-9_.-]*) echo "invalid authorize-eval label: $label" >&2; exit 2 ;;
	esac
	out="$PWD/results/authorize-eval/$label"
	commit=$(cat .build/besydr-commit)
	mkdir -p "$out"
	docker run --rm --name "bench-authorize-eval-$label" \
		-e ISOQUANT_API_KEY -e TYPESAFE_API_KEY -e OCTOHUB_API_KEY -e OPENROUTER_API_KEY \
		-e BESYDR_MODEL="$BESYDR_MODEL" -e BESYDR_DECISION_MODEL="$BESYDR_DECISION_MODEL" \
		-e BESYDR_MAX_TOKENS="$BESYDR_MAX_TOKENS" -e BESYDR_COMMIT="$commit" \
		-e REPEAT -e CASES -e AUTHORIZER -e SIMILARITY -e LOG_LEVEL -e RUN="$label" -v "$out:/out" \
		--entrypoint node "$BASE_IMAGE" /bench/authorize-eval.mjs
	;;
seq)
	run_sequence "$2" "$3" "$4"
	;;
rounds)
	scenario=$2
	count=$3
	shift 3
	mkdir -p ".build/logs/$scenario"
	round=1
	while [ "$round" -le "$count" ]; do
		for arm in "$@"; do
			run_sequence "$scenario" "$arm" "${LABEL:-}$round" > ".build/logs/$scenario/$arm-${LABEL:-}$round.log" 2>&1 &
		done
		wait
		round=$((round + 1))
	done
	;;
report)
	scenario=$2
	shift 2
	node analyze.mjs "results/$scenario" "$@"
	;;
*)
	sed -n '2,17p' "$0"
	exit 2
	;;
esac
