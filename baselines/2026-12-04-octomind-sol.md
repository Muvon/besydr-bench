# Octomind Sol pilot — one matched round, 4 December 2026

One matched pair on dev: Octomind 0.76.7 (`37e2418a`) with
`chatgpt:gpt-6.2-sol`, bare versus the native Besydr plugin at `c4842ba`.
Each arm ran the same 32 requests (28 code changes with hidden tests, four
questions without hidden tests) across ten sessions. The adapter used the
developer prompt from tap `5d067299` and OctoFS 0.29.4 in both arms. The
supervised arm used `isoquant:deepseek-v4.1-flash-1017-fast` for text and
`typesafe:jev-latest` for decisions. This is a first observation, not a
replicated estimate or a comparison with Codex. The second matched Sol
round required for parity with the Codex Sol baseline was not run.

| Totals for one sequence | Bare | With Besydr |
|---|---:|---:|
| Scripted user corrections | 16 | 13 |
| Hidden tests failing at first hand-back (of 28) | 3 | 1 |
| Hidden tests still failing after corrections (of 28) | 2 | 0 |
| First-hand-back violations of rules taught in an earlier session | 12 | 10 |
| Main-model input tokens, excluding cache reads and writes | 938,285 | 1,474,403 |
| Main-model output tokens, including reasoning | 97,185 | 117,548 |
| Minutes in client turns, excluding waits for credentials | 79.4 | 83.6 |
| Besydr model calls / recorded cost | 0 / $0 | 2,022 / $0.4363 |

Both arms initially failed step 4 and recovered. Bare also failed steps 18
and 29 and did not recover either. Separately, both arms' first answers
identified the expected mechanism on all four questions: AnyIO's early
return before iteration, tox's case-sensitive implementation comparison,
pytest's unhandled write/close error, and cattrs' unrenamed literal key.
Those are prose assessments, not test passes.

## Evidence and limits

- Bench source `3f4fe14` with a scratch Octomind adapter. Image used for
  both measured arms: `sha256:f63aa95007c1a69295af4bf9d310212708fef66bed0aca3cbc831051260669cb`.
  The reference-change oracle passed on dev; the cattrs oracle used
  tomlkit 0.13.3 and a fixed Python hash seed.
- On dev, under `results/developer/`, use
  `bare-om-sol-37e2418a-head-c4842ba-3` and
  `besydr-full-om-sol-37e2418a-head-c4842ba-3`.
  Both exited successfully; the completeness check matched every expected
  session/step ID in order and checked the supervised arm's learning records
  and model activity. The two earlier attempts stopped for credential
  handling and are excluded, not spliced into the completed pair.
- The model used a ChatGPT subscription; the dollar figure is Besydr spend
  only. Main-model calls and automatic folds were not measured. A single
  pair does not establish an expected effect size.
