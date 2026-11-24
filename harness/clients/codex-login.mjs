// Reads a Codex login (the auth.json Codex writes after a ChatGPT sign-in) on stdin and prints
// only what a container needs to call the model: the access and ID tokens, without the refresh
// token. Codex needs the field, so it gets an empty string: a container can never rotate the login
// and sign this machine out. `last_refresh` is set to now, so Codex does not try a refresh while
// the access token is valid. Fails when the access token expires within the minutes given as the
// first argument, or when the login is an API key, which would bill per token. Runs on the host,
// from run.sh; prints nothing else.
let text = '';
for await (const chunk of process.stdin) text += chunk;
const login = JSON.parse(text);
if (login.auth_mode !== 'chatgpt' || !login.tokens?.access_token) {
	console.error('no ChatGPT login for Codex on this machine: sign in with `codex login` first');
	process.exit(2);
}
if (login.OPENAI_API_KEY) {
	console.error('the Codex login holds an API key; the bench runs on the subscription');
	process.exit(2);
}
const claims = JSON.parse(Buffer.from(login.tokens.access_token.split('.')[1], 'base64url').toString());
const minutesLeft = Math.floor((claims.exp * 1000 - Date.now()) / 60000);
const minutesNeeded = Number(process.argv[2]);
if (minutesLeft < minutesNeeded) {
	console.error(
		`the Codex login expires in ${minutesLeft} min, the run needs ${minutesNeeded}: ` +
			'use Codex on this machine once to renew it'
	);
	process.exit(2);
}
console.log(
	JSON.stringify({
		auth_mode: 'chatgpt',
		OPENAI_API_KEY: null,
		tokens: { ...login.tokens, refresh_token: '' },
		last_refresh: new Date().toISOString()
	})
);
