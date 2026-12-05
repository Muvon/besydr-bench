// Keeps the registration in the format Octomind reads, without the tokens that let it
// renew the sign-in. run.sh captures stdout and passes it to the container by name.
import { readFileSync } from 'node:fs';

const MS_PER_MINUTE = 60 * 1000;
const REGISTRATION_FIELDS = ['access_token', 'client_id', 'id_token', 'refresh_token', 'scope', 'subject'];

function refuse(reason) {
	console.error(reason);
	process.exit(2);
}

const noRegistration = 'no ChatGPT login for Octomind on this machine. Sign in with `octomind login chatgpt` first';
let login;
try {
	login = JSON.parse(readFileSync(0, 'utf8'));
} catch {
	refuse(noRegistration);
}
if (!login || !REGISTRATION_FIELDS.every((key) => typeof login[key] === 'string') ||
	!login.access_token.trim() || !login.client_id.trim() || !login.subject.trim() ||
	(login.email != null && typeof login.email !== 'string') ||
	!Number.isSafeInteger(login.expires_at) || login.expires_at <= 0) {
	refuse(noRegistration);
}

const minutesNeeded = Number(process.argv[2]);
if (!process.argv[2]?.trim() || !Number.isFinite(minutesNeeded) || minutesNeeded < 0) {
	refuse('MIN_TOKEN_MINUTES must be a nonnegative number');
}
const minutesLeft = (login.expires_at * 1000 - Date.now()) / MS_PER_MINUTE;
if (minutesLeft <= minutesNeeded) {
	refuse(
		`the Octomind login expires in ${Math.max(0, Math.floor(minutesLeft))} min and the run needs ${minutesNeeded}. ` +
		'use Octomind on this machine once to renew it'
	);
}

console.log(JSON.stringify({ ...login, refresh_token: '', id_token: '' }));
