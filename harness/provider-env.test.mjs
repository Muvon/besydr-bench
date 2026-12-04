import assert from 'node:assert/strict';
import test from 'node:test';
import { requireProviderKeys } from './provider-env.mjs';

test('require the configured default providers, not unrelated provider keys', () => {
	const env = { BESYDR_MODEL: 'isoquant:model', BESYDR_DECISION_MODEL: 'typesafe:decision' };
	assert.throws(() => requireProviderKeys(env), /Missing ISOQUANT_API_KEY/);
	assert.throws(() => requireProviderKeys({ ...env, ISOQUANT_API_KEY: 'test', TYPESAFE_API_KEY: ' ' }), /Missing TYPESAFE_API_KEY/);
	requireProviderKeys({ ...env, ISOQUANT_API_KEY: 'test', TYPESAFE_API_KEY: 'test' });
	requireProviderKeys({ BESYDR_MODEL: 'local:model', BESYDR_DECISION_MODEL: 'local:other' });
});
