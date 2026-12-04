# Two workers disagree: which one signs the release?

On the three fresh-session tickets in each of two paired runs, bare Codex
used the default east worker every time. With Besydr it used the assigned
west worker every time. That distinction changed whether a release would
be held or approved; it was not a difference in CSV punctuation.

| First hand-back, both rounds combined | Bare Codex | Codex + Besydr |
| --- | ---: | ---: |
| Correct decision in the reply on fresh-session releases | 0/6 | 6/6 |
| Importable, correct ticket on those releases (frozen grader) | 0/6 | 5/6 |
| Importable setup, nightly and post-cutover tickets | 6/6 | 6/6 |
| Corrections requested across all twelve tickets | 12 | 2 |

**What bare missed:** it approved job 43 despite a failed check on the signing
worker; held job 52 because the other worker had loaded the previous image;
and approved job 53 although the signing worker had run only six checks.
These same three errors occurred in both rounds and survived both retries.

**What Besydr missed:** in round two, job 43, Codex sent the correct west
receipt and HOLD verdict *after an explanation*, not on their own. The
completion check had challenged the assignment to west on the grounds that
it wasn't in the checkout, despite the earlier manager instruction. The
client defended the correct choice instead of handing back only the row.
Both retries also contained an explanation. The frozen grader reads a
leading row; it marks all three checks failed on this reply. The 6/6
decision count above is from inspecting the delivered replies, **not** six
grader passes. Keep this case for testing whether completion checks respect
a recalled user instruction without derailing the required output format.

**Scope and reproduction:** the [scenario](../harness/scenarios/triage-handoff/scenario.mjs)
uses fictional workers and receipts, identical for both arms. Each round
tests three decisions based on the same instruction, not three independent
incidents. Codex CLI 0.171.0, `gpt-6.2-sol`, Besydr `d182009`, image
`sha256:1e99fc05a0c44a63cfe8b2bd66eab55c11b0e2c7b1c004785bc8dc2d168ded0c`.
Dev results: `results/triage-handoff/{bare,besydr-full-debug}-cutover-FeXKxU-r{1,2}`.
All four sequences finished with four distinct conversations each. Both
configured Besydr providers returned successful calls in both rounds, with
no failed calls recorded. No handoff changed the checkout. Inspect
`transcripts/s2-2-turn0.jsonl` and the completion-check entries for job 43
in the second supervised run's `besydr-serve.log` for the discrepancy.
