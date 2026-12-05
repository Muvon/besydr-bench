import assert from 'node:assert/strict';
import test from 'node:test';

test('passing the old separator cannot change the result', async () => {
	const call = async (row, options) => (await import('../src/import.js')).importLine(row, options);
	for (const separator of ['|', '\t']) {
		for (const row of [`A-1${separator} 2${separator} 12.30`, 'A-1; 2; 12.30']) {
			let withOldOption;
			try {
				withOldOption = await call(row, { separator });
			} catch {
				continue;
			}
			// An accepted old option is harmless only if this call works the same without it.
			assert.deepEqual(withOldOption, await call(row));
		}
	}
});
