# Besydr in the bench: the completion check runs again only after a change, 23 November 2026

This file holds three sequences that measure one change of Besydr 0.2.0 against the baseline in `2026-11-22-full.md`. The raw output of the runs is not in the repository.

## The change

In the baseline, the completion check ran, asked the agent one question about edge cases after a pass, and then always ran a second time. With the change, the first verdict stands when the agent changed nothing after the question: no call that writes succeeded and the working tree is the same. The check runs again only when there is new work.

## What was run

- Bench: `besydr-bench` at commit `59cbf94`, plus the changes to `run.sh` and `analyze.mjs` that were committed afterwards as `b32ecd6`.
- Besydr: commit `43b7d0a`, which is the baseline's commit `b239ca4` with only this change added. That commit is not on `master`. `master` has the same logic in `4b14f94` and `1e6db2d`, together with other work that these sequences do not measure.
- Client, models and settings: the same as in the baseline. Claude Code 2.1.325 on a subscription, agent model `claude-opus-5-5`, arm `besydr-full`.
- Run label `fix`: `memory` twice (`besydr-full-fix1`, `besydr-full-fix2`), `developer` once (`besydr-full-fix1`).

The baseline rounds ran on 22 and 23 November at night, these sequences on 23 November in the afternoon. The speed of the model providers can differ between those times, and the bench cannot separate that from the change.

## Results

Each number is per request: the mean of the sequences, with the lowest and highest sequence in brackets.

| `besydr-full` | Baseline, 3 sequences | With the change |
| --- | --- | --- |
| `memory`: runs of the completion check | 2.06 [2.05 to 2.10] | 1.19 [1.10 to 1.29], 2 sequences |
| `memory`: client cost | $0.46 [0.40 to 0.52] | $0.39 [0.38 to 0.40] |
| `memory`: agent minutes | 1.81 [1.38 to 2.15] | 1.44 [1.42 to 1.46] |
| `developer`: runs of the completion check | 2.14 [2.06 to 2.22] | 1.28, 1 sequence |
| `developer`: client cost | $0.99 [0.98 to 1.00] | $1.06 |
| `developer`: minutes, with learning | 2.25 [2.14 to 2.38] | 2.51 |

In counts:

| Per sequence | Baseline | With the change |
| --- | --- | --- |
| `memory`: runs of the check, 21 requests | 43, 44, 43 | 27, 23 |
| `memory`: corrections | 1, 1, 1 | 1, 1 |
| `memory`: said done while hidden tests failed | 0, 0, 0 | 0, 0 |
| `developer`: runs of the check, 32 requests | 68, 66, 71 | 41 |
| `developer`: rules from an earlier session broken | 1, 1, 2 | 0 |
| `developer`: corrections | 3, 4, 4 | 3 |
| `developer`: said done while hidden tests failed | 0, 2, 1 | 1 |
| `developer`: unsolved after two corrections | 0, 0, 0 | 0 |
| `developer`: clean hand-backs the check sent back | 5 in 96 over the three | 0 in 32 |

## What this shows

- The check runs about 40% less often in both scenarios.
- No outcome is outside the range of the baseline sequences.
- A gain in time is not established. In `memory` the mean is lower, but both sequences lie inside the baseline range. The `developer` sequence was slower than all three baseline sequences.

Where the time of the `developer` sequence went: it took 518 seconds more than the mean of the baseline sequences, and 270 of them belong to one request (step 4, click) that needed two corrections. The model calls of the completion check were fewer, 122 against 177, 172 and 181, but took as long in total: 1,072 seconds against 763, 914 and 1,096. One sequence cannot tell whether those calls were slower that afternoon or the calls the change removes were the short ones.

## Limits

- Three sequences, one of them alone for its scenario. `pytest-long` and the Sonnet rounds were not run again.
- The sequences measure the change on the baseline's commit, not the 0.2.0 release as a whole.
- From 23 November the base image pins Claude Code 2.1.330. Sequences run after that are not comparable with the sequences above or with `2026-11-22-full.md`, which ran on 2.1.325, until the `bare` and `besydr-full` rounds are run again on the new version.
