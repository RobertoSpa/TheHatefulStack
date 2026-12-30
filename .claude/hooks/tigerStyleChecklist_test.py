#!/usr/bin/env python3
"""Tests of tigerStyleChecklist. Run: python3 .claude/hooks/tigerStyleChecklist_test.py"""

import io
import json
import sys
import tempfile
import unittest
from datetime import datetime, timedelta
from pathlib import Path
from unittest.mock import patch

sys.path.insert(0, str(Path(__file__).parent))
import tigerStyleChecklist  # noqa: E402

START = datetime(2026, 1, 1, 12, 0, 0)


def write_payload(file_path: str, **fields: str) -> str:
    return json.dumps({"session_id": "s1", "tool_name": "Write", "tool_input": {"file_path": file_path}, **fields})


class TigerStyleChecklistTest(unittest.TestCase):
    def setUp(self) -> None:
        directory = tempfile.TemporaryDirectory()
        self.addCleanup(directory.cleanup)
        self.log = Path(directory.name) / "logs" / "checklist.log"

    def output_of(self, stdin_text: str, now: datetime = START) -> str:
        stdout = io.StringIO()

        with (
            patch.object(tigerStyleChecklist, "LOG", self.log),
            patch.object(sys, "stdin", io.StringIO(stdin_text)),
            patch.object(sys, "stdout", stdout),
        ):
            exit_code = tigerStyleChecklist.main(now)

        self.assertEqual(exit_code, 0)

        return stdout.getvalue()

    def test_a_code_write_shows_the_checklist(self) -> None:
        output = json.loads(self.output_of(write_payload("/repo/src/a.ts")))["hookSpecificOutput"]

        self.assertEqual(output["hookEventName"], "PostToolUse")
        self.assertIn("Two or more assertions per function", output["additionalContext"])

    def test_a_file_that_is_not_code_shows_nothing(self) -> None:
        self.assertEqual(self.output_of(write_payload("/repo/README.md")), "")

    def test_a_second_write_of_one_file_shows_nothing_for_5_minutes(self) -> None:
        self.assertNotEqual(self.output_of(write_payload("/repo/src/a.ts")), "")

        self.assertEqual(self.output_of(write_payload("/repo/src/a.ts"), START + timedelta(seconds=299)), "")
        self.assertNotEqual(self.output_of(write_payload("/repo/src/a.ts"), START + timedelta(seconds=300)), "")

    def test_a_different_file_shows_the_checklist_at_once(self) -> None:
        self.assertNotEqual(self.output_of(write_payload("/repo/src/a.ts")), "")

        self.assertNotEqual(self.output_of(write_payload("/repo/a.ts")), "")

    def test_a_second_chat_and_a_subagent_get_their_own_checklist(self) -> None:
        self.assertNotEqual(self.output_of(write_payload("/repo/src/a.ts")), "")

        self.assertNotEqual(self.output_of(write_payload("/repo/src/a.ts", session_id="s2")), "")
        self.assertNotEqual(self.output_of(write_payload("/repo/src/a.ts", agent_id="a1")), "")

    def test_a_log_line_that_is_not_a_reminder_does_not_stop_the_checklist(self) -> None:
        self.log.parent.mkdir()
        self.log.write_text("garbage\n\nnot-a-date s1 /repo/src/a.ts\n")

        self.assertNotEqual(self.output_of(write_payload("/repo/src/a.ts")), "")

    def test_a_log_that_cannot_be_written_does_not_stop_the_checklist(self) -> None:
        self.log.parent.write_text("a file in the place of the folder")

        self.assertNotEqual(self.output_of(write_payload("/repo/src/a.ts")), "")

    def test_a_payload_with_no_file_path_shows_nothing(self) -> None:
        for stdin_text in ("not json", "[]", "null", "{}", '{"tool_input": "x"}', '{"tool_input": {"file_path": 5}}'):
            with self.subTest(stdin_text):
                self.assertEqual(self.output_of(stdin_text), "")


if __name__ == "__main__":
    unittest.main()
