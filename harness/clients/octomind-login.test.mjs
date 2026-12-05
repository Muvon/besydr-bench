import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import test from 'node:test';
import { fileURLToPath } from 'node:url';

const helper = fileURLToPath(new URL('./octomind-login.mjs', import.meta.url));
const now = Math.floor(Date.now() / 1000);
const registration = {
	access_token: 'fake-access-token',
	client_id: 'test-client',
	email: null,
	expires_at: now + 55 * 60,
	id_token: 'fake-id-token',
	refresh_token: 'fake-refresh-token',
	scope: 'openid',
	subject: 'test-user'
};

function run(input) {
	return spawnSync(process.execPath, [helper, '30'], { input, encoding: 'utf8' });
}

function assertRefused(result, reason) {
	assert.equal(result.status, 2);
	assert.equal(result.stdout, '');
	assert.match(result.stderr, reason);
	assert.equal(result.stderr.trimEnd().split('\n').length, 1);
	for (const key of ['access_token', 'id_token', 'refresh_token']) {
		assert.ok(!result.stderr.includes(registration[key]));
	}
}

test('pass the registration with empty refresh and ID tokens', () => {
	const result = run(JSON.stringify(registration));
	assert.equal(result.status, 0);
	assert.equal(result.stderr, '');
	assert.equal(result.stdout, `${JSON.stringify({ ...registration, refresh_token: '', id_token: '' })}\n`);
});

test('refuse a registration too close to expiry without printing its tokens', () => {
	const result = run(JSON.stringify({ ...registration, expires_at: now + 10 * 60 }));
	assertRefused(result, /use Octomind on this machine once to renew it/);
});

test('refuse malformed JSON and incomplete registrations without printing their tokens', () => {
	assertRefused(run(`"${registration.access_token}`), /no ChatGPT login for Octomind/);
	assertRefused(run(JSON.stringify({ access_token: registration.access_token })), /no ChatGPT login for Octomind/);
});
