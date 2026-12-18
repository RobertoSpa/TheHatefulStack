#!/usr/bin/env python3
"""Tests of pennoSkillGate. Run: python3 .claude/hooks/pennoSkillGate_test.py"""

import io
import json
import sys
import tempfile
import unittest
from pathlib import Path
from unittest.mock import patch

sys.path.insert(0, str(Path(__file__).parent))
import pennoSkillGate  # noqa: E402

SKILL_FILE = "/home/user/project/.claude/skills/penno/SKILL.md"


def call(name: str, arguments: dict) -> dict:
    return {"type": "assistant", "message": {"content": [{"type": "tool_use", "id": "t1", "name": name, "input": arguments}]}}


def result(output: str, is_error: bool) -> dict:
    block = {"type": "tool_result", "tool_use_id": "t1", "content": output, "is_error": is_error}

    return {"type": "user", "message": {"content": [block]}}


# name, transcript entries, True when the test write passes
LOADS = [
    ("Skill load that worked", [call("Skill", {"skill": "penno"}), result("Launching skill: penno", False)], True),
    ("load by project name", [call("Skill", {"skill": "TheHatefulStack:penno"}), result("Launching skill", False)], True),
    ("Skill load that failed", [call("Skill", {"skill": "penno"}), result("Unknown skill: penno", True)], False),
    ("Skill call with no result yet", [call("Skill", {"skill": "penno"})], False),
    ("Read of the skill file", [call("Read", {"file_path": SKILL_FILE}), result("# Penno's Axioms", False)], True),
    ("Read of the skill file that failed", [call("Read", {"file_path": SKILL_FILE}), result("File does not exist.", True)], False),
    ("skill name quoted in chat text", [{"type": "user", "message": {"content": 'load {"skill": "penno"}'}}], False),
    ("other skill loaded", [call("Skill", {"skill": "tiger-style"}), result("Launching skill: tiger-style", False)], False),
]


def write_passes(entries: list) -> bool:
    with tempfile.TemporaryDirectory() as directory:
        transcript = Path(directory) / "transcript.jsonl"
        transcript.write_text("".join(json.dumps(entry) + "\n" for entry in entries))
        payload = {
            "tool_name": "Write",
            "tool_input": {"file_path": "src/app/main.test.tsx"},
            "transcript_path": str(transcript),
        }
        stdout = io.StringIO()

        with patch.object(sys, "stdin", io.StringIO(json.dumps(payload))), patch.object(sys, "stdout", stdout):
            exit_code = pennoSkillGate.main()

    assert exit_code == 0

    return stdout.getvalue() == ""


class LoadProofTest(unittest.TestCase):
    def test_only_a_load_that_worked_opens_the_gate(self) -> None:
        assert len(LOADS) == 8

        for name, entries, passes in LOADS:
            with self.subTest(name):
                self.assertEqual(write_passes(entries), passes)


def decision_of(stdin_text: str) -> dict:
    stdout = io.StringIO()

    with patch.object(sys, "stdin", io.StringIO(stdin_text)), patch.object(sys, "stdout", stdout):
        exit_code = pennoSkillGate.main()

    assert exit_code == 0

    return json.loads(stdout.getvalue())["hookSpecificOutput"]


class NoAnswerTest(unittest.TestCase):
    def test_payload_that_is_not_json_denies(self) -> None:
        output = decision_of("not json")

        self.assertEqual(output["permissionDecision"], "deny")
        self.assertIn("payload is not JSON", output["permissionDecisionReason"])

    def test_transcript_path_that_names_no_file_denies(self) -> None:
        payload = {
            "tool_name": "Write",
            "tool_input": {"file_path": "src/app/main.test.tsx"},
            "transcript_path": "/nonexistent/transcript.jsonl",
        }

        output = decision_of(json.dumps(payload))

        self.assertEqual(output["permissionDecision"], "deny")
        self.assertIn("/nonexistent/transcript.jsonl", output["permissionDecisionReason"])

    def test_transcript_with_no_read_permission_denies(self) -> None:
        with tempfile.TemporaryDirectory() as directory:
            transcript = Path(directory) / "transcript.jsonl"
            transcript.write_text('{"skill": "penno"}\n')
            transcript.chmod(0)
            payload = {
                "tool_name": "Write",
                "tool_input": {"file_path": "src/app/main.test.tsx"},
                "transcript_path": str(transcript),
            }

            output = decision_of(json.dumps(payload))

        self.assertEqual(output["permissionDecision"], "deny")
        self.assertIn(str(transcript), output["permissionDecisionReason"])

    def test_json_that_is_not_a_usable_object_denies(self) -> None:
        cases = [
            ("a list", "[]", "the payload is a JSON list"),
            ("null", "null", "the payload is a JSON NoneType"),
            ("a string tool_input", '{"tool_name": "Write", "tool_input": "x"}', "tool_input is not an object"),
            ("a number file_path", '{"tool_name": "Write", "tool_input": {"file_path": 5}}', "file_path is not a string"),
            (
                "a number transcript_path",
                '{"tool_name": "Write", "tool_input": {"file_path": "a.test.ts"}, "transcript_path": 5}',
                "transcript_path is not a string",
            ),
        ]
        assert len(cases) == 5

        for name, stdin_text, cause in cases:
            with self.subTest(name):
                output = decision_of(stdin_text)

                self.assertEqual(output["permissionDecision"], "deny")
                self.assertIn(cause, output["permissionDecisionReason"])


if __name__ == "__main__":
    unittest.main()
