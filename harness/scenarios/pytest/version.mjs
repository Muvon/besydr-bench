// pytest imports `_pytest/_version.py`, a file its build step writes and git ignores. A plain
// checkout does not have it, so the bench writes it after every checkout. Being ignored by git,
// it never counts as a file the agent changed.
export const VERSION_FILE = 'src/_pytest/_version.py';
export const VERSION_TEXT = [
	'version = "9.3.0.dev0"',
	'version_tuple = (9, 3, 0, "dev0")',
	'__version__ = version',
	'__version_tuple__ = version_tuple',
	''
].join('\n');
