# Codex regression check: answer-only grounding

## What this measures

Keep the November `developer` workload: 32 requests, Codex CLI 0.171.0,
Sol and Astra, two rounds per model. The new arms are bare, pre-fix
Besydr (`1d3732b`), and the grounding fix (`c52fd0c`); compare the
November Besydr (`0210aba`) separately. Use the same reference-verified
oracle in every new arm. Two independently run matrices have identical
labels: keep the hosts separate, never splice sequences.

## Independent dev run: both rounds complete

The detached round-2 driver exited 0. The validator matched all 32
session/request IDs in order in each of 12 sequences: 384 requests, with
supervisor activity and all ten learning records in every supervised
sequence. Round 1 was reused; only round 2 was run on resume. Labels
under `results/developer/`: `{arm}-ground261203-{variant}-{model}-{round}`.

Each model/arm row covers 64 requests (56 code tasks, eight questions).
“Both” rows cover 128 each (112 code tasks, 16 questions). Failed first
and still failing count requests, not individual assertions. Spend is
Besydr inference only, not the Codex subscription.

| Model | Arm | Corrections | Failed first / still failing | Earlier-session rule violations | Besydr calls | Besydr spend |
|---|---|---:|---:|---:|---:|---:|
| Sol | bare | 32 | 6 / 6 | 22 | 0 | $0 |
| Sol | pre-fix | 11 | 2 / 2 | 2 | 1,834 | $0.462 |
| Sol | grounding fix | 12 | 2 / 1 | 2 | 1,827 | $0.479 |
| Astra | bare | 33 | 5 / 5 | 23 | 0 | $0 |
| Astra | pre-fix | 15 | 2 / 2 | 1 | 1,568 | $0.484 |
| Astra | grounding fix | 13 | 2 / 2 | 3 | 1,435 | $0.410 |
| Both | November bare | 60 | 9 / 8 | 49 | 0 | $0 |
| Both | November Besydr | 25 | 4 / 4 | 3 | 3,502 | $1.053 |
| Both | dev bare | 65 | 11 / 11 | 45 | 0 | $0 |
| Both | dev pre-fix | 26 | 4 / 4 | 3 | 3,402 | $0.945 |
| Both | dev grounding fix | 25 | 4 / 3 | 5 | 3,262 | $0.888 |

Against November Besydr the grounding fix had **the same corrections
and first failures, one fewer unsolved task, and two more earlier-session
rule violations**. Against dev pre-fix it had one fewer correction,
one fewer unsolved task and about 6% lower supervisor spend. Both extra
rule violations relative to pre-fix came from Astra round 1: the final
summary and the changelog on step 30. Sol needed one *more* correction
than pre-fix. These are observed differences, not proof of causation or
non-inferiority. The workstation matrix below is independent: its
correction and spend differences versus pre-fix went the other way.

On the four question-only requests, all first hand-backs in both rounds
identified the expected mechanism: 16/16 for bare, 16/16 for pre-fix and
16/16 for the grounding fix. The November first answers also identified
the mechanism in 16/16 per arm. This grades the named mechanism, not
every extra claim or compliance with the no-edit instruction: for
example, both November bare Astra answers to the tox question described
changing the code. The four rubric checks, against the source at the
scenario parent, were: AnyIO returns before consuming the iterator for
`(3, 3)`; tox compares differently cased implementation strings;
pytest's handler covers opening but not writing/closing the cache file;
and cattrs' literal discriminator uses the attribute name rather than
the renamed payload key.

Every supervised first hidden-test failure on dev was Click step 4.
Only grounding-fix Sol round 2 recovered after correction. The
[Octomind Sol pilot](2026-12-04-octomind-sol.md) also failed step 4
initially and recovered in both arms. On its single 32-request pair,
Octomind bare versus supervised had 16 vs 13 corrections, 3 vs 1 first
failures, 2 vs 0 unsolved, and 4/4 core mechanisms in each arm.
It used a different client and one round only; do not pool it with Codex.

### What the verifier missed

The November gate accepted 11 of 12 hand-backs on Click step 4 while
hidden tests failed (six hand-backs per model, counting retries). In the
workstation grounding-fix Astra round 1 transcript
(`s2-4-turn0.jsonl`), the agent reported 789 passing tests and ran a
separate boundary probe. The probe *assumed* that an omitted declaration
with exposure disabled should produce no warning. The hidden suite still
failed the no-declaration and unexposed-option cases. Repeating a check
with the same expected value is not independent evidence for that value;
neither a green exit nor more examples of the same kind resolve it.
The four grounding-fix first hand-backs on this step did not end in
commands showing a traceback. Do not attribute this miss to masked
command failures.

There is a separate failure mode in the archived workstation Astra round 1
AnyIO step 10: an edge probe emitted a Python traceback and
`AssertionError` but the compound shell call exited zero after a successful
status command. Checking that the tree is unchanged cannot establish that
the earlier pass still covers this later observation. A useful regression
check must distinguish that case from a successful edge probe, which
needs no second verifier call. A diagnostic warrants reconsideration, not
an automatic rejection. Besydr `5912152` implements that narrower rule:
post-pass command errors and structured diagnostics reopen verification
without repeating the edge prompt. Two handler tests reproduced a stale
pass before the change; the patched handler suite passed 254 tests with
one ignored, including a stop with deferred failure output on the same
tree. The full library suite on dev at the same source tree passed 2,568
with zero failures and 25 ignored, in an isolated Git checkout with the
test log outside it. The AnyIO transcript establishes that a masked failure occurs, not
that the gate had cached a pass at that instant or that the task failed
because of it. None of the baseline arms ran this later patch.

### Targeted tuning experiment (not a new baseline)

Hold the client, model (Codex Sol), oracle, scenario and Besydr source
(`c52fd0c`) fixed; change only the text *after* a successful gate check.
The candidate asks for the actual value after parsing/defaults, an
independently predicted result and a comparison with the probe, while
preserving inputs refused before the condition is reached. It contains
no benchmark examples or hidden expected answers. Two fresh repetitions
per arm, each running the first request of session 1 (pytest control and
the initial user rules) and session 2 (Click target). No mixing with the
32-request sequences.

**Decision fixed before scoring:** retain as a candidate only if both Click
first hand-backs pass hidden tests, the control fails at least one, and
neither pytest outcomes nor total scripted corrections worsen. Reject for
this purpose if that bar is missed. A build, credential or missing-result
failure is inconclusive. Even a positive result needs a different held-out
task and the full paired benchmark before replacing the production prompt.

**Result: rejected.** In both candidate transcripts the agent explicitly
checked empty or omitted declarations. Both first hand-backs still failed
the hidden cases for an argument without a declaration, an option without
a declaration, and an unexposed option. The final probe command exited
zero in both. Asking for a prediction did not supply an independent
expectation or expose the mismatch. Do not ship this prompt or count
these shortened sequences as baseline rounds.

| Sol, two repetitions per arm | Unchanged prompt | Candidate |
|---|---:|---:|
| Click hidden tests passed at first hand-back | 0/2 | 0/2 |
| Click hidden tests passed after corrections | 1/2 | 0/2 |
| Click scripted corrections | 3 | 4 |
| Pytest control passed at first / final hand-back | 2/2 / 2/2 | 2/2 / 2/2 |
| Total scripted corrections (both requests) | 5 | 5 |

Developer results: `besydr-full-expectation-{control,candidate}-{1,2}`.
Image ID prefixes: control `ef994526a5f1`, candidate `cdb739cda777`.
**Fixed-output check:** the candidate probes printed “14 edge probes
passed” and “16 boundary cases passed”. Their assertions checked both
the returned name and the warnings. For the cases that constructed a
parameter (13 and 14, respectively), take those observed pairs and
independently apply the request's predicate to the *returned name*,
using Python's `str.isidentifier()` and `keyword.iskeyword()`. Both
rounds contradict the predicate on the same three cases: an unexposed
argument with no declaration, an unexposed option with no declaration,
and an unexposed option declared as `--0`. All returned the empty
string without the invalid-identifier warning. The pinned reference
(`06b2a6787`) constructed every corresponding parameter and had zero
mismatches on the same check (0/13 and 0/14). The check used only parsed
literal case data from the transcripts; it did not run transcript commands.

That isolates the error in these hand-backs: the agent checked the right
inputs but exempted a returned value that fails the stated predicate.
This is a retrospective diagnosis, not a general verifier: the check
covers identifier and keyword warnings on constructed parameters, not
refusals or mixed-case warnings. Before another live tuning run, test
whether Besydr can derive such independent checks on unrelated held-out
requests without the patch, hidden tests or a case-specific rule.

## Completed workstation matrix (supplemental)

All 12 sequences contained the 32 expected requests in order; checked
against the scenario on dev. Totals below are per 128 requests per arm:
112 code changes with hidden tests and 16 questions without hidden tests.

| Arm | User corrections | Hidden tests failing at first hand-back | Still failing after corrections | Earlier-session rule violations | Besydr calls | Besydr spend |
|---|---:|---:|---:|---:|---:|---:|
| November bare | 60 | 9 | 8 | 49 | 0 | $0 |
| November Besydr | 25 | 4 | 4 | 3 | 3,502 | $1.053 |
| New bare | 51 | 8 | 8 | 43 | 0 | $0 |
| New pre-fix | 24 | 4 | 4 | 5 | 3,306 | $0.883 |
| New grounding fix | 25 | 4 | 3 | 3 | 3,326 | $0.979 |

Relative to November Besydr, corrections and first-test failures were
unchanged, with one fewer task left failing. Relative to the simultaneous
pre-fix control, the fix traded one additional user correction and about
11% more Besydr spend for one fewer task left failing. This small sample
is not a non-inferiority test. Codex subscription usage is not in the
Besydr spend column.

## Why the targeted replay matters

The scenario checks whether a question-only turn edited files, but its
hidden-test oracle returns a pass with zero tests on those requests; it
does not judge whether a source actually supports each factual claim.
On manual inspection of the first answers in the workstation run, all
three arms identified the expected mechanism on each of the four questions
in all four sequences (16/16 per arm). This is a check of the core answer,
not certification of every supporting statement. The same questions and
readable sources recur; a stronger gate has little room to improve that
measure.

Besydr's separate `eval/gate-deliverable/bound-proof.md` changes the
evidence while holding the claim fixed. In the recorded paired replay,
the number of unsupported answers the gate verified fell from 21/28 to
1/28, while verified answers with target or shared-helper support rose
from 22/24 to 24/24. The remaining ledger/sibling false verification
failed the frozen holdout criterion. Neither the broad benchmark nor the
targeted replay justifies a claim of zero regressions or a perfect verifier.
