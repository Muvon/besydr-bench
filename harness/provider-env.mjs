// The two default providers require an environment key. Catch a missing one before collecting
// a supervised result: Besydr can continue serving hooks even when its model calls fail.
export function requireProviderKeys(env) {
	for (const [provider, key] of [['isoquant', 'ISOQUANT_API_KEY'], ['typesafe', 'TYPESAFE_API_KEY']]) {
		if ([env.BESYDR_MODEL, env.BESYDR_DECISION_MODEL].some(name => name?.startsWith(provider + ':')) && !env[key]?.trim()) {
			throw new Error(`Missing ${key} for the configured ${provider} model`);
		}
	}
}
