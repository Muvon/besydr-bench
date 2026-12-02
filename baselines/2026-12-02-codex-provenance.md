# Codex Stop continuations were learned as user rules

A Stop continuation was stored in the Codex rollout with role `user`, in a `hook_prompt` wrapper. A Codex 0.172 capture labels the block's origin `harness`, not `user`. Importing it as ordinary user speech made Besydr's exact-quote check accept Besydr's own words. Rejudging the same quote with a stronger model would not fix its authorship.

## Exposure before the fix

Across the saved Codex sequences in `results/*/*` with a Besydr directory and client metadata, compare every nonempty `user_rule.quote` in the final learning store to the complete `EDGE_CHECK_NOTE`. Join matching lesson IDs to that sequence's `kind: injection` activity records. A single injection can carry several lessons.

| Scenario | Saved verified rules | Quotes from the completion note | Injections carrying these lessons / all injections | Lesson exposures | Exposures outside the source session |
| --- | ---: | ---: | ---: | ---: | ---: |
| developer | 104 | 31 | 45 / 132 | 62 | 30 |
| permissions | 31 | 2 | 0 / 31 | 0 | 0 |

These are exposures of identifiable surviving records, not user corrections, nor an estimate of all incorrect lessons. The new sequence score uses the scripted user's actual messages in each cited session as the reference, not the supervisor's note or another model. It reports unknown sessions separately. A match is necessary for a user rule, but doesn't judge the rule's scope or usefulness.

## Fixed-input replay on dev

Built baseline `f5b0c4d` and its provenance patch in the same release build environment. In fresh containers, sent the same Codex session-start, prompt and session-end hooks with a rollout containing the tally request, two repository rules, an assistant hand-back, a harness-origin Stop continuation containing the edge note, and an assistant final. Repeated three times per binary. Same text model (`isoquant:deepseek-v4.1-flash-1017-fast`) and decision model (`typesafe:jev-latest`); only the binary differed.

| Three repetitions, totals | Baseline | Patched |
| --- | ---: | ---: |
| Histories admitting the hook as user speech | 3/3 | 0/3 |
| Histories retaining the actual request | 3/3 | 3/3 |
| Saved rules with human / hook quotes | 6 / 0 | 6 / 0 |
| Supervisor model calls | 29 | 25 |
| Supervisor tokens in / out | 13,084 / 3,900 | 11,286 / 3,075 |
| Supervisor cost | $0.005318 | $0.003132 |

The history result is the direct regression check. Neither arm happened to extract a hook quote in these three short sessions; the archived runs above, not this replay, demonstrate the downstream failure. Spend fell 41% in the replay, which is not a forecast of end-to-end costs or downstream corrections.

## Live Codex comparison on dev

One `besydr-full` sequence per binary, tally sessions 1 and 2, one request each. Codex CLI 0.172.0 with `gpt-6.2-sol`; same Besydr models as the replay. Baseline binary SHA-256 starts `aefc4dbc48ea`, patched binary `7dbc46530e2b`.

| Two requests per build | Baseline | Patched |
| --- | ---: | ---: |
| Hidden tests passed at first hand-back | 2/2 | 2/2 |
| User corrections (missing changelog in session 1) | 1 | 1 |
| Saved user-rule quotes: matched / unmatched / unknown source | 3 / 0 / 0 | 3 / 0 / 0 |
| Lessons saved (all kinds) / recalled | 7 / 7 | 4 / 5 |
| Besydr calls | 73 | 67 |
| Besydr cost | $0.022145 | $0.021356 |

No hook errors or interrupted learning in either arm. The measured cost difference is 3.6%; one pair cannot distinguish that from run-to-run variability. Earlier-session rule breaks were zero for both builds. No change to the completion gate, no claim of fewer corrections, and no migration or removal of already stored lessons.

## Why not turn off the completion check?

Octobench's hidden tests see the **final** result, after any intervention. In the dev snapshot of 72 `results-*` directories, 295 validated one-shots or longrun turns could be matched to Besydr activity: 109 of 243 passing units had been sent back after a gap or an unsettled advisory; 12 of 52 failing units ended with a supervisor pass. Neither says whether the work was already correct at the instant the gate intervened. The scan omitted 7 infrastructure failures; 46 longrun records could not be split by prompt. Versions, clients and tasks differ.

In the older `results-gate-ab-{base,new}-r1` comparison, only 16 units matched by case and repetition. Among the 14 passing in both, only the old gate flagged four and only the new gate flagged three (exact McNemar p=1). The paired gate cost difference was +$0.0002 per unit, not a demonstrated saving. Changing gate thresholds on the strength of the unpaired averages would risk trading false stops for missed errors.

Use the same task and an executable oracle in each arm, as in [SWE-Skills-Bench](https://arxiv.org/abs/2603.15401); a skill or note need not help merely because it was retrieved. Track actual corrections separately from exposure, following the distinction between developer pushback and eventual resolution in [How Coding Agents Fail Their Users](https://arxiv.org/abs/2605.29442). Neither paper evaluates this patch.
