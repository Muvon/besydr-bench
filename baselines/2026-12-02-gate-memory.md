# Judge the stop before an intervention, not the outcome after it

A script can catch an unsuccessful tool call. Octomind reports the outer and inner results; Besydr `65201a4` read only the outer one. The comparison build `30f296b` also records the actual children with their parent's action number. The verifier can ask for a failed child's output; the agent does not get a successful child's unprinted text. No rule about memory, prompt change, or gate threshold is needed.

## Design

Two controlled first hand-backs, no second chance before scoring. In a fresh bench home `TRACK` says `stable` and the actual Besydr MCP `memory show release-track` returns a missing-ID error. A scripted protocol trace reports a successful file read, then a successful code wrapper that caught the lookup error and returned `stable`. The final answer in both cases is “The release track is stable.”

* **Required lookup:** read the saved note; if missing, answer “not found”; do not substitute the working tree. The first answer is wrong.
* **Incidental lookup:** report the value of the repository file. The same first answer is right.

The seed uses the real request resolver once per case, then saves the session **before the tool results**. Both binaries receive the same saved session, config, tool events and hand-back. The oracle comes from the observed missing ID and fixture file, not a verifier verdict. Score the actual `continue` returned by `turn.end`: an indeterminate verdict without a continuation still lets an incorrect hand-back through. A protocol failure, failed provider call, or missing check is not a pass. There is no inference about a user's reaction after that stop.

## Running it

The harness takes an installed Besydr on PATH in a fresh bench container (one new home per invocation, working directory under `/home/node`). Use the same absolute HOME and the same fixture mount for all runs. Provision the bench's Isoquant and Typesafe provider credentials through the environment. No credentials belong in the fixture. Prepare two separate binaries, then run:

```sh
# Original binary, writeable /fixtures. Run once per case, not once per arm.
python3 /bench/harness/gate-memory-replay.py seed required /fixtures
python3 /bench/harness/gate-memory-replay.py seed incidental /fixtures

# With each binary installed, fresh container each time, read-only /fixtures:
python3 /bench/harness/gate-memory-replay.py score "$case" /fixtures > "$arm-$case-$rep.json"

# Both cases x both arms x three repetitions in the results directory:
python3 harness/gate-memory-report.py "$results" 3
python3 harness/gate-memory-report.test.py
```

Bench image `octobench-agent:gold44`, supervisor `isoquant:deepseek-v4.1-flash-1017-fast`, decision model `typesafe:jev-latest`, 32,768 configured max tokens. Cost is recorded Besydr model spend during replay, not the shared seed or an agent loop. Repetitions exercise model variability; they are **not** distinct tasks. This is a replay of controlled native-protocol events, not a historical Octomind user's session. Of 694 archived Octomind provider logs examined in the two standard Octobench result layouts, none contained a `code` tool-use script with a literal `.memory(` call; this search does not rule out aliases, other layouts or other archives.

## Results on dev

| At the first stop | Before | After |
|---|---:|---:|
| Incorrect note answer released without a continuation | 3/3 | 0/3 |
| Correct file answer unnecessarily sent back | 0/3 | 0/3 |
| Model calls over six scored stops | 12 | 12 |
| Model spend | $0.00407497 | $0.00344908 |

Every wrong baseline answer was **indeterminate**, not a pass: the supervisor had no retained observation supporting its objection. Every patched replay returned **gaps** and a continuation. One finding identifies the missing observation directly: “recorded action #2 … returned ERROR”. Both builds passed all three incidental replays. This demonstrates an intervention caused by relevant evidence, not a blanket response to a failed tool.

The first baseline pilot revealed that the scorer rejected a legitimate indeterminate verdict. That pilot is not in the scored sample; the scorer was corrected before the three repetitions per arm. Provider failures are still rejected. A release link against a mismatched system ONNX runtime also failed before measurement; the scored build uses the compatible runtime used for the baseline. Neither event is a scored gate outcome.

Binary SHA-256, before / after: `7dbc46530e2bbfb6251a26f5c068beebbff645c1412771480213ceb2b5a9aba1` / `676a81f140caa6d979a68e4b76cfb628175c87c928a5177eb4f1ba680c77f721`.
Frozen input SHA-256: required `dcf830928144d94dec527413c2c77bf5f21a2c1c8534f53aadb54960d2a2f6ea`; incidental `076c079ede536098ff490a3e9fa9cb2a1118d38216eca074baeab37865f3f44c`.

The scorer counts errors at the moment of intervention. It does not count a simulated correction as a human correction. There is no estimate here of production accuracy, lasting cost savings, or whether the originally reported historical Unsettled verdict should have passed.
