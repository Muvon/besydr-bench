import json
from pathlib import Path
import runpy
from tempfile import TemporaryDirectory
import unittest

summarize = runpy.run_path(str(Path(__file__).with_name("gate-memory-report.py")))["summarize"]


class PreInterventionComparison(unittest.TestCase):
    def setUp(self):
        temp = TemporaryDirectory()
        self.addCleanup(temp.cleanup)
        self.root = Path(temp.name)
        for arm in ("before", "after"):
            for case in ("incidental", "required"):
                correct = case == "incidental"
                row = dict(case=case, correct=correct, sent_back=correct == (arm == "before"),
                           cost=.01, calls=2, input_sha256=case)
                (self.root / f"{arm}-{case}-1.json").write_text(json.dumps(row))

    def test_both_error_directions_are_counted_at_the_stop(self):
        result = summarize(self.root, 1)
        self.assertEqual(result["before"], dict(unnecessary=1, missed=1, calls=4, cost=.02))
        self.assertEqual(result["after"], dict(unnecessary=0, missed=0, calls=4, cost=.02))

    def test_a_different_input_or_missing_repetition_is_not_a_pair(self):
        path = self.root / "after-required-1.json"
        row = json.loads(path.read_text())
        row["input_sha256"] = "different"
        path.write_text(json.dumps(row))
        with self.assertRaisesRegex(ValueError, "different pre-intervention states"):
            summarize(self.root, 1)
        path.unlink()
        with self.assertRaises(FileNotFoundError):
            summarize(self.root, 1)


if __name__ == "__main__":
    unittest.main()
