#!/bin/sh
# Keeps the Claude Code login of running bench containers fresh, for runs longer than one access
# token lives. Each agent turn starts a new `claude` process, which reads its login file again, so
# writing a newer access token into that file is enough.
#
# Only this Mac renews the login: its own Claude Code does that near expiry and stores the new
# token in the Keychain. This loop copies the access part of it (never the refresh token, see
# harness/clients/claude-login.mjs) into every running container named bench-*. When the token
# is close to expiry and nothing on the Mac has renewed it, the loop makes one small `claude -p`
# call, which renews it.
#
#   ./login-sync.sh &        stop with: kill <pid>
set -eu
cd "$(dirname "$0")"

CHECK_SECONDS=20
# Renew when fewer minutes than this are left. Claude Code renews only close to expiry: a call
# with 11 minutes left did not renew it.
RENEW_MINUTES=4
CREDENTIALS=/home/node/.claude/.credentials.json

login() {
	if [ "$(uname)" = Darwin ]; then
		security find-generic-password -s 'Claude Code-credentials' -w
	else
		cat "$HOME/.claude/.credentials.json"
	fi | node harness/clients/claude-login.mjs "$1"
}

rm -rf .build/login-sync
last=""
while true; do
	if ! login "$RENEW_MINUTES" > /dev/null 2>&1; then
		echo "$(date +%H:%M) login close to expiry, renewing on this Mac"
		claude -p 'Reply with OK.' > /dev/null 2>&1 || echo "$(date +%H:%M) renewal call failed"
	fi
	current=$(login 0) || { echo "$(date +%H:%M) no valid login on this Mac"; sleep "$CHECK_SECONDS"; continue; }
	for container in $(docker ps --format '{{.Names}}' | awk '/^bench-/'); do
		# A container gets the token when it changes, and once when it is first seen.
		marker=".build/login-sync/$container"
		if [ "$current" != "$last" ] || [ ! -f "$marker" ]; then
			printf '%s' "$current" | docker exec -i -u root "$container" sh -c \
				"cat > $CREDENTIALS.new && chown node:node $CREDENTIALS.new && chmod 600 $CREDENTIALS.new && mv $CREDENTIALS.new $CREDENTIALS" &&
				mkdir -p .build/login-sync && touch "$marker" &&
				echo "$(date +%H:%M) login written to $container"
		fi
	done
	last=$current
	sleep "$CHECK_SECONDS"
done
