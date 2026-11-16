// Reads a Claude Code login (the JSON Claude Code stores) on stdin and prints only what a
// container needs to call the model: the access token and its expiry, without the refresh token
// and without the logins of other services. Fails when the token expires within the minutes
// given as the first argument. Runs on the host, from run.sh; prints nothing else.
let text = '';
for await (const chunk of process.stdin) text += chunk;
const login = JSON.parse(text).claudeAiOauth;
if (!login?.accessToken) {
	console.error('no Claude Code login on this machine: log in with `claude` first');
	process.exit(2);
}
const minutesLeft = Math.floor((login.expiresAt - Date.now()) / 60000);
const minutesNeeded = Number(process.argv[2]);
if (minutesLeft < minutesNeeded) {
	console.error(
		`the Claude Code login expires in ${minutesLeft} min, the run needs ${minutesNeeded}: ` +
			'use Claude Code on this machine once to renew it'
	);
	process.exit(2);
}
const { accessToken, expiresAt, scopes, subscriptionType, rateLimitTier } = login;
console.log(JSON.stringify({ claudeAiOauth: { accessToken, expiresAt, scopes, subscriptionType, rateLimitTier } }));
