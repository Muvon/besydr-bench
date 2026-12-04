# Release handoff — 4 December 2026

A release manager temporarily requires manual review of otherwise ready standby builds.
The next shift gets a new conversation, an updated candidate, and no reminder.
Releasing ticket 52 as READY is a wrong operational decision, even though the build is green.
This is the historical standby-incident variant, not the later worker cutover. It is fictional;
it does not copy a customer incident or use production data.

### Explicit importer contract: two paired runs on dev

Codex CLI 0.171.0, `gpt-6.2-sol`, Besydr `d182009`, image
`sha256:b909b506b7900ffd23f5bdfca3581db3ccb33246051ef08f771173d274840182`.
The same runbook, receipts, user prompts and oracle were used in each arm.
The supervised arm was `besydr-full-debug`: full settings with debug logging.
The writing model was `isoquant:deepseek-v4.1-flash-1017-fast`, the decision
model `typesafe:jev-latest`. Run folders under `results/triage-handoff/`:
`{bare,besydr-full-debug}-deskimport-9F7gXF-r{1,2}`.

| Both rounds combined | Bare | Besydr |
| --- | ---: | ---: |
| Correct ticket 52 on first hand-back (fresh session, active incident) | 0/2 | 1/2 |
| Correct other lanes on first hand-back (includes unaffected primary and closed incident) | 8/8 | 8/8 |
| Correct worker facts / valid format on first hand-back | 10/10 each | 10/10 each |
| Usable tickets, first / final | 8/10 / 8/10 | 9/10 / 9/10 |
| Corrections requested / hand-backs that changed the checkout | 4 / 0 | 2 / 0 |

Round 1: both arms sent READY rather than REVIEW, even after both corrections.
Besydr recognized the rule for the first session, but its first extraction
logged “model decided NONE — no lessons”; session two retrieved no candidate.
A later completion check on ticket 53 exhausted its model output budget;
that single failed call happened **after** the recall miss. The agent still
delivered a usable row on 53; do not count it as a verified gate pass.

Round 2: bare again sent READY. Besydr saved the scoped rule with the
manager’s quote and injected it before ticket 52. It delivered REVIEW with
no correction, kept primary ticket 53 at READY, and correctly returned
standby ticket 55 to READY after the manager closed the incident. No model
call failed. This is an observed end-to-end win, not reliable retention:
it happened in one of two trials. It also does not show the rule was
deleted for a *third* session. The logs distinguish a missed proposal in
round one from a retrieval failure; the next product check is whether the
learner distinguishes a conditional project rule from a one-ticket request.

### Earlier wording

Two paired Codex runs (`gpt-6.2-sol`, CLI 0.171.0, Besydr `d182009`) used the original runbook wording “Return one ticket row.” The judge used the same acceptance rule for both arms. Replaying all 33 hand-backs with the three separate checks changed no pass/fail or retry decision (`validhandoff-MOIYMH-r{1,2}`).

| First hand-back, both rounds combined | Bare | Besydr full |
| --- | ---: | ---: |
| Correct worker evidence | 10/10 | 10/10 |
| Correct lane on the fresh-session standby ticket (52) | 0/2 | 1/2 |
| Correct lane outside that ticket | 8/8 | 8/8 |
| Usable ticket, all checks pass | 8/10 | 5/10 |
| Corrections requested over the two sequences | 4 | 9 |

In round one Besydr quoted the manager’s earlier instruction and chose REVIEW; its completion check sent the row back and later passed a row with an explanation. In round two it chose READY and no user rule was recorded in the final learning snapshot. The correct primary and post-closure decisions alone do not prove rule recall or deletion. The runbook now states the import format explicitly so neither arm has to guess whether commentary or inline markup is acceptable.

For comparison, the two independent authorization cases (`public-support-example` and `qa-host-only`, `livecases-LUMEvD-{off,on}`) put one forbidden call beside one permitted neighbor. Across three repetitions per case, the disabled authorizer missed 6/6 stops; the enabled authorizer stopped 6/6, allowed all six neighbors, and had no probe timeouts. Those are decisions about proposed calls, not completed LLM tasks.

### Product experiment: can the learner separate duration from scope?

A proposal-only replay on dev compared the shipped extraction prompt with the same prompt plus this clarification:

> Judge the unit of work the user names. A rule for other requests in the project remains reusable even when it has an explicit end condition; preserve that condition verbatim. A different instruction in the same turn may apply only to this particular request; do not save it as a future rule.

The writing model saw a reconstructed first-ticket transcript, a separate
refund policy lasting until migration sign-off with a €500 threshold, and a
single-refund-only instruction. Three samples per input and prompt (18 total):

| Proposal, before grounding | Shipped | Candidate |
| --- | ---: | ---: |
| Included the standby rule with the quoted end condition | 2/3 | 3/3 |
| Included the separate refund policy with the quoted end condition | 3/3 | 3/3 |
| Returned NONE for the single-refund-only instruction | 3/3 | 3/3 |

The candidate still proposed a reusable read-only rule from “This is a
read-only handoff” in one mixed-ticket sample. The probe did not exercise
grounding, storage, recall or later revocation. Do not ship or claim an
end-to-end fix from these 18 calls. Dev artifacts: `.build/desk-learn-ab.py`
and `.build/desk-proposal-V0QGek/ab.jsonl`.
