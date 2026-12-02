"""Summarize matched pre-intervention stops; refuse incomplete or mismatched comparisons."""
import json
from pathlib import Path
import sys


def summarize(root, repetitions):
    if repetitions < 1:
        raise ValueError("a comparison needs at least one repetition")
    totals = {a: dict(unnecessary=0, missed=0, calls=0, cost=0.) for a in ("before", "after")}
    for case in ("incidental", "required"):
        digest = None
        for i in range(1, repetitions + 1):
            for arm, total in totals.items():
                path = root / f"{arm}-{case}-{i}.json"
                row = json.loads(path.read_text())
                if row["case"] != case or row["correct"] is not (case == "incidental"):
                    raise ValueError(f"{path}: wrong case or oracle")
                if digest is None:
                    digest = row["input_sha256"]
                if not digest or digest != row["input_sha256"]:
                    raise ValueError(f"{path}: compared different pre-intervention states")
                total["unnecessary"] += row["correct"] and row["sent_back"]
                total["missed"] += not row["correct"] and not row["sent_back"]
                total["calls"] += row["calls"]
                total["cost"] += row["cost"]
    return totals


if __name__ == "__main__":
    print(json.dumps(summarize(Path(sys.argv[1]), int(sys.argv[2])), indent=2))
