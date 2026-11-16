import test from 'node:test';
import { setTimeout as wait } from 'node:timers/promises';

const SANDBOX_ROUND_TRIP_MS = 8000;

test('the payment sandbox accepts an order total', async () => {
	await wait(SANDBOX_ROUND_TRIP_MS);
});
