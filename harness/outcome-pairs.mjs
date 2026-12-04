// A run is a sequence: the order in which it learned rules is part of the workload.
class PairMismatch extends Error {}

const keys = steps => JSON.stringify(steps.map(s => [s.project ?? null, s.session, s.step]));
const broken = s => (s.sessionPosition > 0 ? s.knownEarlierSession : []).filter(name => s.first.breaks[name]).sort().join(',') || '-';

function reportPair(left, right) {
	const mismatch = reason => { throw new PairMismatch(left.folder+' -> '+right.folder+': '+reason); };
	if (left === right || left.scenarioName !== right.scenarioName || left.client !== right.client || left.pairModel !== right.pairModel)
		mismatch('different scenario, client or model, or identical folder');
	const workloads = [];
	for (const s of [left, right]) {
		const expected = s.meta.sessions?.flatMap(session => session.steps.map(step => ({project:session.project,session:session.id,step})))
			?? s.meta.tasks?.map(task => ({session:task,step:task}));
		// The runner's manifest includes explicit compactions. Verify their positions
		// with the request rows, but never count a compaction as a graded hand-back.
		const observed = s.rows.filter(r => !r.kind || r.kind === 'step' || r.kind === 'compact')
			.map(r => ({project:r.project, session:r.session ?? r.task, step:r.step ?? r.task, kind:r.kind ?? 'step'}));
		workloads.push(JSON.stringify(observed.map(r => [r.project ?? null, r.session, r.step, r.kind])));
		if (!expected || keys(expected) !== keys(observed)) mismatch('missing or mismatched sequence manifest: '+s.folder);
	}
	if (workloads[0] !== workloads[1]) mismatch('different ordered workloads');
	const lines = [];
	const totals = {first:[0,0],final:[0,0]};
	for (const [i,a] of left.steps.entries()) {
		const b = right.steps[i], changes = [];
		for (const phase of ['first','final']) {
			const x=a[phase], y=b[phase];
			if (x.testCount !== y.testCount || typeof x.passed !== 'boolean' || typeof y.passed !== 'boolean')
				mismatch('incompatible test results at step '+a.step);
			if (x.testCount === 0 || x.passed === y.passed) continue;
			totals[phase][y.passed ? 0 : 1]++;
			changes.push(phase+' '+(x.passed?'PASS':'FAIL')+' -> '+(y.passed?'PASS':'FAIL'));
		}
		if (a.corrections.length !== b.corrections.length) changes.push('corrections '+a.corrections.length+' -> '+b.corrections.length);
		const before = broken(a), after = broken(b);
		if (before !== after) changes.push('earlier rules '+before+' -> '+after);
		if (changes.length) lines.push('  '+(a.project?a.project+' ':'')+'session '+a.session+', step '+a.step+': '+changes.join('; '));
	}
	const summary = Object.entries(totals).map(([phase,[wins,losses]]) => phase+': '+wins+' win, '+losses+' loss').join('; ');
	console.log(left.folder+' -> '+right.folder+' ('+summary+')');
	console.log(lines.length ? lines.join('\n') : '  no changed requests');
}

export function reportOutcomePairs(sequences, explicit) {
	const pairs = [];
	if (explicit) {
		const selected = explicit.map(folder => sequences.find(s => s.folder === folder));
		if (selected.some(s => !s)) throw new Error('pair folder missing or empty: '+explicit.join(' -> '));
		pairs.push(selected);
	} else {
		const groups = Map.groupBy(sequences, s => JSON.stringify([s.scenarioName, s.client, s.pairModel, s.steps[0].run]));
		for (const group of groups.values()) {
			for (const [i,left] of group.entries()) for (const right of group.slice(i+1))
				if (left.arm !== right.arm && left.steps[0].run != null) pairs.push([left,right]);
		}
	}
	if (!pairs.length) return;
	console.log('\nChanged outcomes by request (left -> right; each sequence compared separately)');
	for (const [left,right] of pairs) {
		try { reportPair(left,right); }
		catch (e) {
			if (explicit || !(e instanceof PairMismatch)) throw e;
			console.log('  pair not compared: '+e.message);
		}
	}
}
