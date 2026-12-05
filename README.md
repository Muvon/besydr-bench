# Besydr bench

[Besydr](https://besydr.com) helps developers who use coding agents avoid repeating the same correction. It learns a rule in one session, recalls it when a later task calls for it, and checks the work when the agent says it’s done. This is Muvon’s public benchmark of its own product.

**[Install Besydr](https://besydr.com/install)** · [Which agents does it work with?](https://besydr.com/docs/clients) · [How the benchmark works](BENCHMARK.md)

![Besydr benchmark, November 2026. On five Python projects, Claude Code needed 76% fewer developer corrections (45 to 11); Codex needed 58% fewer (60 to 25).](assets/benchmark-summary.svg)

*Agent alone → same agent with Besydr. Both took longer per request. These are scripted runs, not a prediction about your projects.*

The [release-triage scenario](BENCHMARK.md#the-triage-scenario) also tests whether a read-only sign-off cites the right run and distinguishes failure from insufficient evidence. Its [handoff variant](BENCHMARK.md#the-triage-handoff-scenario) asks whether the next shift signs from the right worker when two receipts disagree during a regional cutover. These are separate from the published coding results.

## What the benchmark found

> “Run only the test files that cover your change.”

That’s a [real rule from the scenario](harness/scenarios/developer/steps.mjs). Claude Code saved it in the first project’s notes. When the developer switched projects, the note stayed behind: the agent ran the whole suite and needed the correction again. Besydr could recall the rule across projects. The [Claude Code report](https://besydr.com/blog/claude-code-benchmark-with-and-without-besydr) traces the difference to those saved notes.

Each round replayed **32 requests across ten sessions** in pytest, Click, AnyIO, cattrs, and tox. The agent alone kept its built-in memory. The Besydr setup also enabled command checks and trials of new rules. Both got the same requests and the same hidden tests from real upstream changes.

| Five-project runs · agent alone → with Besydr | Claude Code · Opus 5.5 | Codex · Sol and Astra |
| --- | ---: | ---: |
| Requests per setup | 96 (three rounds) | 128 (two per model) |
| Corrections the developer sent | 45 → 11 (76% fewer) | 60 → 25 (58% fewer) |
| Violations of rules from earlier sessions | 45 → 4 | 49 → 3 |

### What did it cost?

**Claude Code** worked 21 seconds longer per request. Its client cost at API prices fell from $1.24 to $0.99, plus $0.01 for Besydr’s model calls. In the separate single-project test, Claude Code’s own notes already kept every rule. Besydr improved no outcome there and increased agent time from 0.84 to 1.81 minutes per request.

**Codex** used 21% fewer fresh tokens on GPT-6.2 Sol and 27% fewer on Astra, even without tool-output condensing. Time per request including learning rose by about 20–21%. [Read the Codex report](https://besydr.com/blog/codex-benchmark-with-and-without-besydr).

**Keep your tests.** Besydr’s completion check accepted all 3 failing Claude Code submissions and 11 of 12 failing Codex submissions in the five-project runs. It also accepted all 11 failures in Claude Code’s long-session test. [Completion-check follow-up](baselines/2026-11-23-completion-check.md)

<details>
<summary><strong>Compare the four outcomes per 100 requests</strong></summary>

![Claude Code per 100 requests, alone versus with Besydr: earlier-rule violations 47 vs 4; corrections 47 vs 11; false done 6 vs 3; unsolved after two corrections 5 vs 0.](assets/claude-code-results.svg)

![Codex per 100 requests, alone versus with Besydr: earlier-rule violations 38 vs 2; corrections 47 vs 20; false done 7 vs 3; unsolved after two corrections 6 vs 3.](assets/codex-results.svg)

The charts count events across all requests; one request can break two rules. The dated baselines use only requests after the first session for the earlier-rule rate.

</details>

[Claude Code baseline and run ranges](baselines/2026-11-22-full.md) · [Codex per-model baselines](baselines/2026-11-24-codex.md) · [Codex before Besydr 0.8.0](baselines/2026-12-05-codex-0-8-0.md) · [Claude Code and Octomind, short scenarios](baselines/2026-12-05-claude-octomind-short.md) · [Octomind pilot](baselines/2026-12-04-octomind-sol.md)

## Try the benchmark

Want to see how the code is judged? With Git, Node.js and a POSIX shell, you can run the smallest scenario without Docker, an account, or model calls:

```sh
git clone https://github.com/Muvon/besydr-bench.git
cd besydr-bench
sh harness/scenarios/tally/selfcheck.sh
```

The check prints eight lines like this:

```text
task 1: start files fail, solution pass, visible unit tests pass
```

“Start files fail” is the expected result: the hidden test rejects the unfinished code and accepts the reference solution. This tests the judges, not either agent. To inspect the scenarios, add a client, or reproduce full comparisons, use the [benchmark guide](BENCHMARK.md). Full Docker comparisons require the private Besydr source at `../besydr`.

The harness supports Claude Code, Codex, and Octomind. An [Octomind run](BENCHMARK.md#run-with-octomind) must fit within the time left on a ChatGPT access token. The container cannot renew it, and a fresh token lasts about an hour.

## About this benchmark

<a href="https://www.producthunt.com/products/besydr?embed=true&amp;utm_source=badge-featured&amp;utm_medium=badge&amp;utm_campaign=badge-besydr" target="_blank" rel="noopener noreferrer"><img alt="Besydr - A self-learning supervisor for coding agents | Product Hunt" width="250" height="54" src="https://api.producthunt.com/widgets/embed-image/v1/featured.svg?post_id=1337907&amp;theme=light&amp;t=1796114194312"></a>

Cite the [harness](CITATION.cff) and the dated baseline, naming the scenario, model, and setups. Reports include run ranges, not raw transcripts. To challenge a result, [open a benchmark issue](https://github.com/Muvon/besydr-bench/issues) with the metric and your calculation; don’t include credentials or unredacted logs.

The benchmark is public but has no declared open-source license. The Besydr product source is separate and closed.
