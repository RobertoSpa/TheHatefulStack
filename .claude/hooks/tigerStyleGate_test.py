#!/usr/bin/env python3
"""Tests of tigerStyleGate. Run: python3 .claude/hooks/tigerStyleGate_test.py"""

import io
import json
import sys
import tempfile
import unittest
from pathlib import Path
from unittest.mock import patch

sys.path.insert(0, str(Path(__file__).parent))
import tigerStyleGate  # noqa: E402

SKILL_LOAD = [
    {"message": {"content": [{"type": "tool_use", "id": "t1", "name": "Skill", "input": {"skill": "tiger-style"}}]}},
    {"message": {"content": [{"type": "tool_result", "tool_use_id": "t1", "content": "Launching skill"}]}},
]
OTHER_LOAD = [
    {"message": {"content": [{"type": "tool_use", "id": "t1", "name": "Skill", "input": {"skill": "penno"}}]}},
    {"message": {"content": [{"type": "tool_result", "tool_use_id": "t1", "content": "Launching skill"}]}},
]


def output_of(tool_name: str, file_path: str, entries: list, subagent_entries: "list | None" = None) -> str:
    """The text that the gate prints. An empty text lets the write pass."""
    with tempfile.TemporaryDirectory() as directory:
        transcript = Path(directory) / "transcript.jsonl"
        transcript.write_text("".join(json.dumps(entry) + "\n" for entry in entries))

        if subagent_entries is not None:
            own = Path(directory) / "transcript" / "subagents" / "agent-a1.jsonl"
            own.parent.mkdir(parents=True)
            own.write_text("".join(json.dumps(entry) + "\n" for entry in subagent_entries))

        payload = {
            "agent_id": "a1",
            "tool_name": tool_name,
            "tool_input": {"file_path": file_path},
            "transcript_path": str(transcript),
        }
        stdout = io.StringIO()

        with patch.object(sys, "stdin", io.StringIO(json.dumps(payload))), patch.object(sys, "stdout", stdout):
            exit_code = tigerStyleGate.main()

    assert exit_code == 0

    return stdout.getvalue()


class TigerStyleGateTest(unittest.TestCase):
    def test_a_code_write_with_no_loaded_skill_is_refused(self) -> None:
        paths = ["src/a.ts", "src/a.tsx", "eslint-rules/a.js", "a.jsx", "a.config.mjs", "a.cjs", "a.mts", "a.cts", "hooks/a.py", "src/a.test.ts"]

        for path in paths:
            for tool_name in ("Write", "Edit"):
                with self.subTest(path=path, tool_name=tool_name):
                    decision = json.loads(output_of(tool_name, path, OTHER_LOAD))["hookSpecificOutput"]

                    self.assertEqual(decision["permissionDecision"], "deny")
                    self.assertIn("the tiger-style skill is not loaded", decision["permissionDecisionReason"])

    def test_a_code_write_after_a_load_passes(self) -> None:
        self.assertEqual(output_of("Write", "src/a.ts", SKILL_LOAD), "")

    def test_a_subagent_opens_the_gate_with_its_own_load_or_the_load_of_its_parent(self) -> None:
        cases = [
            ("its own load", OTHER_LOAD, SKILL_LOAD, True),
            ("the load of the parent", SKILL_LOAD, OTHER_LOAD, True),
            ("the load of the parent, with no own transcript yet", SKILL_LOAD, None, True),
            ("no load", OTHER_LOAD, OTHER_LOAD, False),
        ]

        for name, parent, own, passes in cases:
            with self.subTest(name):
                self.assertEqual(output_of("Write", "src/a.ts", parent, own) == "", passes)

    def test_a_file_that_is_not_code_passes(self) -> None:
        for path in ("README.md", "package.json", "src/app/main.css", "security/policy.yaml", "notes.tsx.txt"):
            with self.subTest(path):
                self.assertEqual(output_of("Write", path, OTHER_LOAD), "")

    def test_a_read_of_a_code_file_passes(self) -> None:
        self.assertEqual(output_of("Read", "src/a.ts", OTHER_LOAD), "")


if __name__ == "__main__":
    unittest.main()
