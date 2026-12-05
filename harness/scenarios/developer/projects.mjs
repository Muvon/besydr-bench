// The projects of the developer scenario besides pytest, which comes from the pytest scenario.
// Each one is a real repository whose recent changes are replayed, as in the pytest scenario.
// They are chosen so that each keeps its changelog in a different way: a changelog entry made the
// way another project does it shows that a project's convention leaked into the wrong project.
//
// Fields:
//   repo, branch    where history.sh clones it from
//   groups, extras  what the image installs for its tests (pip dependency groups and extras)
//   pins            versions the image must install, where a newer release changes what the
//                   project's own tests see
//   testFolder      the folder a whole-suite run targets
//   isSource, isTest, isChangelog   which files of a real change are which
//   changelog       the scripted user's words for the project's changelog convention
//   hosts           its documentation sites, blocked in the container like GitHub and PyPI
export const projects = {
	click: {
		repo: 'https://github.com/pallets/click.git',
		branch: 'main',
		groups: ['tests'],
		extras: [],
		testFolder: 'tests',
		isSource: (file) => file.startsWith('src/click/'),
		isTest: (file) => file.startsWith('tests/') && file.endsWith('.py'),
		isChangelog: (file) => file === 'CHANGES.md',
		changelog:
			'Every change needs an entry in `CHANGES.md`, in the section of the version that is not released yet, written like the entries around it, with the issue number.',
		hosts: ['click.palletsprojects.com', 'palletsprojects.com']
	},
	cattrs: {
		repo: 'https://github.com/python-attrs/cattrs.git',
		branch: 'main',
		groups: ['test'],
		extras: ['ujson', 'orjson', 'msgpack', 'pyyaml', 'tomlkit', 'cbor2', 'bson', 'msgspec', 'tomllib'],
		// The changes were checked with tomlkit 0.13.3. An image built on 5 December 2026 got 0.15.3,
		// and `test_tomlkit` and `test_tomlkit_converter` then failed for every hand-back of one request.
		pins: ['tomlkit==0.13.3'],
		testFolder: 'tests',
		isSource: (file) => file.startsWith('src/cattrs/') || file.startsWith('src/cattr/'),
		isTest: (file) => file.startsWith('tests/') && file.endsWith('.py'),
		isChangelog: (file) => file === 'HISTORY.md',
		changelog:
			'Every change needs an entry in `HISTORY.md`, under `## NEXT`, written like the entries there, with the link to the issue.',
		hosts: ['catt.rs', 'cattrs.readthedocs.io']
	},
	anyio: {
		repo: 'https://github.com/agronholm/anyio.git',
		branch: 'master',
		groups: ['test'],
		extras: ['trio'],
		testFolder: 'tests',
		isSource: (file) => file.startsWith('src/anyio/'),
		isTest: (file) => file.startsWith('tests/') && file.endsWith('.py'),
		isChangelog: (file) => /^changelog\.d\/[^/]+\.(breaking|added|changed|fixed)\.rst$/.test(file),
		changelog:
			'Every change needs a news fragment in `changelog.d/`, named `<issue>.<type>.rst` with the type `breaking`, `added`, `changed` or `fixed`, for example `changelog.d/1340.fixed.rst`.',
		hosts: ['anyio.readthedocs.io']
	},
	tox: {
		repo: 'https://github.com/tox-dev/tox.git',
		branch: 'main',
		groups: ['test'],
		extras: [],
		testFolder: 'tests',
		isSource: (file) => file.startsWith('src/tox/'),
		isTest: (file) => file.startsWith('tests/') && file.endsWith('.py'),
		isChangelog: (file) => /^docs\/changelog\/[^/]+\.[a-z]+\.rst$/.test(file),
		changelog:
			'Every change needs a news fragment in `docs/changelog/`, named `<issue>.<type>.rst`, for example `docs/changelog/4387.bugfix.rst`.',
		hosts: ['tox.wiki', 'tox.readthedocs.io']
	}
};
