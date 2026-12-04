import { test } from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { mkdtempSync, mkdirSync, writeFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

function smoke(t) {
	const root = mkdtempSync(join(tmpdir(), 'outcome-pairs-'));
	t.after(() => rmSync(root, {recursive:true, force:true}));
	function arm(arm, run, outcomes, model = 'smoke', order = [1,2,3], manifest = [2,3]) {
		const dir = join(root, arm + '-' + run);
		mkdirSync(dir);
		const sessions = [{id:1,project:'project',steps:[1]}, {id:2,project:'project',steps:manifest}];
		writeFileSync(join(dir, 'meta.json'), JSON.stringify({client:'codex', clientModel:model, sessions}));
		const rows = order.map(step => {
			if (step === 4) return {kind:'compact',session:2,project:'project',step,folds:[{trigger:'manual'}]};
			const [first, final, corrections] = outcomes[step-1];
			return {kind:'step', scenario:'smoke', arm, run, clientModel:model, session:step===1?1:2,
				sessionPosition:step===1?0:1, project:'project', step, knownEarlierSession:step===1?[]:['summary'],
				first:{passed:first,testCount:step===3?0:1,breaks:{summary:step===3 && arm==='bare'}},
				final:{passed:final,breaks:{}}, corrections:Array.from({length:corrections},()=>({rules:[]}))};
		});
		writeFileSync(join(dir,'results.jsonl'), rows.map(r=>JSON.stringify(r)).join('\n'));
	}
	const control = [[false,false,1],[true,true,0],[true,true,1]];
	const candidate = [[true,true,0],[false,false,1],[true,true,0]];
	function report(...args) {
		return spawnSync(process.execPath, ['analyze.mjs',root,...args], {encoding:'utf8',cwd:new URL('..',import.meta.url)});
	}
	return {arm, control, candidate, report};
}

test('equal failure totals still identify the winning and losing requests, within each sequence', t => {
	const {arm, control, candidate, report} = smoke(t);
	for (const run of ['r1','r2']) {
		arm('bare',run,control); arm('besydr',run,candidate);
	}
	const r=report(); assert.equal(r.status,0,r.stderr);
	for (const run of ['r1','r2']) assert.ok(r.stdout.includes('bare-'+run+' -> besydr-'+run));
	assert.match(r.stdout,/session 1, step 1: first FAIL -> PASS; final FAIL -> PASS; corrections 1 -> 0/);
	assert.match(r.stdout,/session 2, step 2: first PASS -> FAIL; final PASS -> FAIL; corrections 0 -> 1/);
	assert.match(r.stdout,/session 2, step 3: corrections 1 -> 0; earlier rules summary -> -/);
	assert.match(r.stdout,/final: 1 win, 1 loss/);
});

test('explicit pairing accepts different labels, refuses partial, reordered or mismatched sequences', t => {
	const {arm, control, report} = smoke(t);
	arm('bare','base',control); arm('bare','current',control);
	arm('bare','partial',control,'smoke',[1,2]); arm('bare','reordered',control,'smoke',[1,3,2]);
	arm('bare','othermodel',control,'other');
	let r=report('--pair','bare-base','bare-current');
	assert.equal(r.status,0,r.stderr); assert.match(r.stdout,/no changed requests/);
	for(const [name,message] of [
		['partial','mismatched sequence manifest'], ['reordered','mismatched sequence manifest'],
		['othermodel','different scenario, client or model'], ['missing','pair folder missing']
	]) {
		r=report('--pair','bare-base','bare-'+name);
		assert.notEqual(r.status,0,name);
		assert.ok(r.stderr.includes(message),r.stderr);
	}
});

test('verify the compaction in manifest order without grading it as a request', t => {
	const {arm, control, report} = smoke(t);
	for (const [run, order] of [['a',[1,2,4,3]],['b',[1,2,4,3]],['missing',[1,2,3]],['late',[1,2,3,4]]])
		arm('bare',run,control,'smoke',order,[2,4,3]);
	arm('bare','other-fold',control,'smoke',[1,2,3,4],[2,3,4]);
	const different=report('--pair','bare-a','bare-other-fold');
	assert.notEqual(different.status,0); assert.match(different.stderr,/different ordered workloads/);
	const ok=report('--pair','bare-a','bare-b');
	assert.equal(ok.status,0,ok.stderr); assert.match(ok.stdout,/no changed requests/);
	for (const run of ['missing','late']) {
		const bad=report('--pair','bare-a','bare-'+run);
		assert.notEqual(bad.status,0); assert.match(bad.stderr,/mismatched sequence manifest/);
	}
});
