<p align="center"><a href="https://besydr.com"><img src="assets/besydr-wordmark.svg" alt="Besydr website" width="268" height="80"></a></p>

# Besydr bench

[Besydr](https://besydr.com) is a supervisor for developers who use coding agents. If you tell your agent “run only the tests for this change,” Besydr can bring that rule back in a later session and check the work when the agent says it’s done. This repository is where Muvon tests whether that means you have to repeat yourself less.

**[Install Besydr](https://besydr.com/install)** to connect it to your agent. You don’t need this repository or the private source to use the product. The [client guide](https://besydr.com/docs/clients) explains what Besydr can check in Claude Code, Codex, OpenCode, and pi.

<a href="https://www.producthunt.com/products/besydr?embed=true&amp;utm_source=badge-featured&amp;utm_medium=badge&amp;utm_campaign=badge-besydr" target="_blank" rel="noopener noreferrer"><img alt="Besydr - A self-learning supervisor for coding agents | Product Hunt" width="250" height="54" src="https://api.producthunt.com/widgets/embed-image/v1/featured.svg?post_id=1337907&amp;theme=light&amp;t=1796114194312"></a>

## What the benchmark found

On five Python projects, the scripted developer sent **76% fewer corrections to Claude Code** and **58% fewer to Codex** with Besydr. Both clients took longer per request. These are Muvon’s measurements of its own product, not an independent evaluation.

| November 2026 · agent alone → with Besydr | Claude Code · Opus 5.5 | Codex · GPT-6.2 Sol and Astra |
| --- | ---: | ---: |
| Requests per setup | 96 | 128 |
| Corrections the developer sent | 45 → 11 | 60 → 25 |
| Violations of rules from earlier sessions | 45 → 4 | 49 → 3 |

**What was compared?** Each round replayed 32 requests across ten sessions in pytest, Click, AnyIO, cattrs, and tox. The developer stated each personal rule once. Both setups got the same requests and hidden tests; the agent alone kept its built-in memory. The Besydr setup also enabled command checks and trials of new rules. Opus ran three rounds per setup; each Codex model ran two.

### Claude Code: fewer reminders across projects

![Claude Code per 100 requests, alone versus with Besydr: earlier-rule violations 47 vs 4; corrections 47 vs 11; false done 6 vs 3; unsolved after two corrections 5 vs 0.](assets/claude-code-results.svg)

Opus took **21 seconds longer per request**. Its client cost at API prices fell from $1.24 to $0.99 per request, plus $0.01 for Besydr’s model calls. The result changed when the developer stayed in one project: Claude Code’s own notes already kept every rule, and Besydr increased agent time from 0.84 to 1.81 minutes per request without improving outcomes.

[Read the Claude Code report](https://besydr.com/blog/claude-code-benchmark-with-and-without-besydr) · [Check the baseline and run ranges](baselines/2026-11-22-full.md)

### Codex: fewer corrections, more time

![Codex per 100 requests, alone versus with Besydr: earlier-rule violations 38 vs 2; corrections 47 vs 20; false done 7 vs 3; unsolved after two corrections 6 vs 3.](assets/codex-results.svg)

Sol used **21% fewer fresh tokens** and Astra used **27% fewer**, even though Codex could not condense tool output in these runs. Time per request, including learning, rose by about 20–21%.

[Read the Codex report](https://besydr.com/blog/codex-benchmark-with-and-without-besydr) · [Check the per-model baselines](baselines/2026-11-24-codex.md)

**How to read the numbers:** The table gives event counts; one request can break two rules. Both charts show events per 100 requests across *all* sessions. The baseline reports use only requests *after the first session* for their earlier-rule rate.

**Why hidden tests still matter:** In the five-project runs, Besydr’s completion check accepted 3 of 3 failing Claude Code submissions and 11 of 12 failing Codex submissions. It also accepted all 11 failures in Claude Code’s long-session test. Fewer corrections did not make the check a substitute for tests. See the [completion-check follow-up](baselines/2026-11-23-completion-check.md).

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

## Cite or question a result

Cite the [harness](CITATION.cff) and the dated baseline, naming the scenario, model, and setups. Reports include run ranges, not raw transcripts. To challenge a result, [open a benchmark issue](https://github.com/Muvon/besydr-bench/issues) with the metric and your calculation; don’t include credentials or unredacted logs.

The benchmark is public but has no declared open-source license. The Besydr product source is separate and closed.
