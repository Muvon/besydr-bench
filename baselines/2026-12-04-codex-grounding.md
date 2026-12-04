# Codex regression check: answer-only grounding

## What this measures

Keep the November `developer` workload: 32 requests, Codex CLI 0.171.0,
Sol and Astra, two rounds per model. The new arms are bare, pre-fix
Besydr (`1d3732b`), and the grounding fix (`c52fd0c`); compare the
November Besydr (`0210aba`) separately. Use the same reference-verified
oracle in every new arm. Two independently run matrices have identical
labels: keep the hosts separate, never splice sequences.

## Completed workstation matrix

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
