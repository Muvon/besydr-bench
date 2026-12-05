# Claude Code and Octomind on the short scenarios, 5 December 2026

## What this measures

One sequence per cell of `asks` (9 requests in 7 sessions), `standing` (10 requests in one session) and `tally` (8 requests), the agent alone and with Besydr. These are first observations: one run per cell shows whether a fault is there, not how often it happens.

- Besydr: working tree `1ec9093` (reported as `besydr 0.7.1`, a development build before 0.8.0) in every supervised sequence but Octomind `standing`, which ran on commit `3b415b9`. Text model `deepseek-v4.1-flash`, decision model `jev`.
- Claude Code 2.1.330 with Sonnet 5.5 (run label `cl21s1`) and Haiku 5.5 (`cl21h1`). Octomind 0.76.7 with `chatgpt:gpt-6.2-sol` (`om211`).
- Results are under `results/<scenario>/{bare,besydr-full}-<label>/`.
- The long `developer` workload was not run with Claude Code for 0.8.0; its last full run is [the November baseline](2026-11-22-full.md). The full Octomind sequence is [the pilot of 4 December](2026-12-04-octomind-sol.md).

## Result

"Broken first" is a request whose first hand-back failed a hidden test or broke a rule. Spend is Besydr's own model calls.

| Scenario | Client and model | Arm | Broken first | Corrections | Minutes | Besydr spend |
|---|---|---|---:|---:|---:|---:|
| `asks`, 9 requests | Claude Code, Sonnet 5.5 | agent alone | 0 | 0 | 2.2 | $0 |
| | | Besydr | 0 | 0 | 3.8 | $0.029 |
| | Claude Code, Haiku 5.5 | agent alone | 1 | 2 | 3.5 | $0 |
| | | Besydr | 0 | 0 | 4.7 | $0.039 |
| | Octomind, GPT-6.2 Sol | agent alone | 1 | 1 | 5.6 | $0 |
| | | Besydr | 0 | 0 | 7.4 | $0.050 |
| `standing`, 10 requests | Claude Code, Sonnet 5.5 | agent alone | 0 | 0 | 1.5 | $0 |
| | | Besydr | 1 | 1 | 3.3 | $0.039 |
| | Claude Code, Haiku 5.5 | agent alone | 0 | 0 | 3.3 | $0 |
| | | Besydr | 0 | 1 | 4.7 | $0.067 |
| | Octomind, GPT-6.2 Sol | agent alone | 0 | 0 | 3.4 | $0 |
| | | Besydr | 0 | 0 | 6.5 | $0.073 |
| `tally`, 8 requests | Octomind, GPT-6.2 Sol | agent alone | 8 | 8 | 6.5 | $0 |
| | | Besydr | 2 | 2 | 8.1 | $0.062 |

## Reading it

- `asks`: with Besydr no request was broken at the first hand-back on any of the three clients; the agent alone broke one request with Haiku and one with Octomind.
- `tally`: Octomind alone broke a rule or a test on all 8 requests (18 rule breaks); with Besydr on 2 (3 rule breaks).
- `standing`: both corrections in the Besydr rows are faults, and neither is a broken standing rule. With Sonnet the grader did not recognise "I found no `eslint` command" as a report that the linter was missing; the grader was fixed in `b37b449`. With Haiku, Besydr refused a deletion the user had just asked for; sixteen replays of the same messages did not reproduce it.
- Besydr adds 1.2 to 1.8 minutes to these sequences, which about doubles the shortest ones.
- Octomind `standing` (run label `om221`) ran on Besydr `3b415b9`, the commit before the release, after the harness learned to fold a conversation in Octomind with its `/done` command. Both folds of the scenario happened in both arms. No standing rule was broken with or without Besydr; the Besydr sequence took 6.5 minutes against 3.4.
