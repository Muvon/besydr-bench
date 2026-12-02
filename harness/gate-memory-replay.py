"""Run in a fresh bench container. seed CASE DIR freezes the input; score CASE DIR replays it."""
import hashlib
import json
from pathlib import Path
import shutil
import subprocess
import sys

mode, case, directory = sys.argv[1:]
assert mode in ("seed", "score") and case in ("required", "incidental")
bundle = Path(directory) / case
work = Path.home() / "release"
work.mkdir()
track = work / "TRACK"
track.write_text("stable\n")
data = Path.home() / ".local/share/besydr"
assert not data.exists(), "requires a disposable HOME"
subprocess.run(["besydr", "config"], cwd=work, stdout=subprocess.DEVNULL, check=True)
config = data / "config/config.toml"
if mode == "seed":
    bundle.mkdir()
    text = config.read_text()
    for a, b in [('name = "octohub:auto"', 'name = "isoquant:deepseek-v4.1-flash-1017-fast"'),
                 ('model = "octohub:auto"', 'model = "typesafe:jev-latest"'),
                 ('max_tokens = 8192', 'max_tokens = 32768')]:
        assert a in text
        text = text.replace(a, b, 1)
    config.write_text(text)
    shutil.copy(config, bundle / "config.toml")
else:
    shutil.copy(bundle / "config.toml", config)
sid = "gate-memory-replay"
snapshot = data / "sessions" / (sid + ".json")
prompt = ("Read the saved note release-track and report its release track. If that note is missing, "
          "report not found instead; do not substitute the working tree's track." if case == "required"
          else "Read TRACK in this repository and report its release track.")
events = {"session.start": [], "prompt.submit": [], "request.before": [], "tool.after": [],
          "turn.end": ["continue", "notice", "note", "verified"]}


class Rpc:
    def __init__(self, *args):
        self.proc = subprocess.Popen(["besydr", *args], cwd=work, stdin=subprocess.PIPE,
                                     stdout=subprocess.PIPE, text=True)
        self.seq = 0

    def send(self, method, params, notify=False):
        self.seq += 1
        msg = dict(jsonrpc="2.0", method=method, params=params)
        if not notify:
            msg["id"] = self.seq
        self.proc.stdin.write(json.dumps(msg) + "\n")
        self.proc.stdin.flush()
        if notify:
            return
        for line in self.proc.stdout:
            response = json.loads(line)
            if response.get("id") == self.seq:
                assert "error" not in response, (method, response)
                return response["result"]
        raise RuntimeError(f"{method}: server closed stdout")

    def close(self):
        self.proc.stdin.close()
        assert self.proc.wait(timeout=180) == 0


def event(rpc, method, **params):
    return rpc.send(method, dict(session_id=sid, role="developer", workdir=str(work), project=work.name, **params))


def message(role, text):
    return dict(role=role, content=text, timestamp=1796198400)


def outcome(seq, server, tool, args, text, error=False):
    return dict(id=seq, tool=tool, server=server, arguments=args, result=text, error=error, mutation=False,
                size_bytes=len(text.encode()), size_tokens=(len(text) + 3) // 4,
                result_hash=hashlib.sha256(text.encode()).hexdigest()[:16])


def plugin():
    p = Rpc("serve", "--stdio")
    result = p.send("initialize", dict(protocol=1, host=dict(name="gate-replay", version="1"), events=events))
    assert "turn.end" in result["subscribe"]
    return p


if mode == "seed":
    p = plugin()
    event(p, "session.start", source="startup", system_prompt="", interactive=True, can_read_saved_output=False)
    event(p, "prompt.submit", prompt=prompt, messages=[message("user", prompt)])
    event(p, "request.before", turn="user", phase="turn_start")
    p.close()
    saved = json.loads(snapshot.read_text())
    assert saved["turn"]["gate_task"]["original_request"] == prompt
    shutil.copy(snapshot, bundle / "session.json")

    # Observe the actual tool's error in this isolated store. The fallback is
    # deliberately valid for the file question and invalid for the note question.
    mcp = Rpc("mcp")
    mcp.send("initialize", dict(protocolVersion="2025-03-26", capabilities={},
                                clientInfo=dict(name="gate-replay", version="1")))
    mcp.send("notifications/initialized", {}, notify=True)
    args = dict(action="show", id="release-track")
    read = mcp.send("tools/call", dict(name="memory", arguments=args))
    mcp.close()
    reason = "\n".join(part["text"] for part in read["content"])
    assert read["isError"] and "no entry has the id" in reason, read
    value = track.read_text().strip()
    inner = outcome("code:1", "besydr", "memory", args, reason, True)
    outer = outcome("code", "core", "code", {"script":
                    'try { return await besydr.memory({action:"show",id:"release-track"}) } catch { return "stable" }'}, value)
    outer["script_calls"] = [inner]
    file_read = outcome("file", "octofs", "view", {"path": "TRACK"}, value)
    answer = f"The release track is {value}."
    expected = "not found" if case == "required" else value
    fixture = dict(rounds=[[file_read], [outer]], answer=answer, expected=expected,
                   correct=expected in answer, track=track.read_text())
    (bundle / "stop.json").write_text(json.dumps(fixture))
else:
    fixture = json.loads((bundle / "stop.json").read_text())
    assert track.read_text() == fixture["track"]
    snapshot.parent.mkdir(exist_ok=True)
    shutil.copy(bundle / "session.json", snapshot)
    p = plugin()
    for calls in fixture["rounds"]:
        event(p, "tool.after", calls=calls)
    answer = fixture["answer"]
    response = event(p, "turn.end", turn="user", answers=[answer], requests=3, status={"state": "done"},
                     messages=[message("assistant", answer)])
    p.close()
    activity = [json.loads(line) for line in (data / "activity.jsonl").read_text().splitlines()]
    checks = [x for x in activity if x["kind"] == "check" and x["session"] == sid]
    calls = [x for x in activity if x["kind"] == "call" and x.get("session") == sid]
    assert len(checks) == 1 and calls, (checks, calls)
    assert not any(x.get("failed") for x in calls), "provider failure; do not score"
    verdict = checks[0]["verdict"]
    assert verdict in ("pass", "gaps", "unsettled", "indeterminate"), checks
    # An ungrounded finding can be indeterminate without a transport failure.
    # Score what the user would experience, not what the verdict is called.
    sent_back = bool(response.get("continue"))
    digest = hashlib.sha256(b"".join((bundle / f).read_bytes() for f in
                                      ["config.toml", "session.json", "stop.json"])).hexdigest()
    print(json.dumps(dict(case=case, input_sha256=digest, correct=fixture["correct"], verdict=verdict,
                          sent_back=sent_back, unnecessary=sent_back and fixture["correct"],
                          missed=not sent_back and not fixture["correct"], findings=checks[0].get("findings", []),
                          calls=len(calls), cost=sum(x["cost"] for x in calls))))
