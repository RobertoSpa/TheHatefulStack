#!/usr/bin/env python3
"""Tests of signInGate. Run: python3 .claude/hooks/signInGate_test.py"""

import io
import json
import sys
import tempfile
import unittest
from pathlib import Path
from unittest.mock import patch

sys.path.insert(0, str(Path(__file__).parent))
import signInGate  # noqa: E402

ROOT = Path(__file__).resolve().parents[2]

SIGN_IN = """Sign-in
1. Goal: the page has a favicon. Test command: `pnpm verify`
2. Branch: `feat/favicon`
3. git status: clean
4. Files: `index.html`. Worst outcome: each clone shows a 404 in the tab
5. Stop condition: a gate refuses the icon file"""

SIGN_IN_TABLE = """Sign-in | Answer
Goal | the page has a favicon
Test command | `pnpm verify`
Branch | `feat/favicon`
git status | clean
Files | `index.html`
Worst outcome | each clone shows a 404 in the tab
Stop condition | a gate refuses the icon file"""


def said(text: str, speaker: str = "assistant") -> dict:
    return {"type": speaker, "message": {"content": [{"type": "text", "text": text}]}}


def wrote(file_path: str = "README.md", tool: str = "Write", field: str = "file_path") -> dict:
    return {"type": "assistant", "message": {"content": [{"type": "tool_use", "id": "t1", "name": tool, "input": {field: file_path}}]}}


def tool_output(text: str) -> dict:
    return {"type": "user", "message": {"content": [{"type": "tool_result", "tool_use_id": "t1", "content": text}]}}


def reason_of(stdin_text: str) -> str:
    """The reason that holds the message, or "" when the message goes to the user."""
    stdout = io.StringIO()

    with patch.object(sys, "stdin", io.StringIO(stdin_text)), patch.object(sys, "stdout", stdout):
        exit_code = signInGate.main()

    assert exit_code == 0

    if stdout.getvalue() == "":
        return ""

    output = json.loads(stdout.getvalue())
    assert output["decision"] == "block"

    return output["reason"]


def hold_reason(entries: list, message: str = "The page has a favicon.", **more: object) -> str:
    with tempfile.TemporaryDirectory() as directory:
        transcript = Path(directory) / "transcript.jsonl"
        transcript.write_text("".join(json.dumps(entry) + "\n" for entry in entries))
        payload = {"hook_event_name": "Stop", "transcript_path": str(transcript), "last_assistant_message": message, **more}

        return reason_of(json.dumps(payload))


# name, transcript entries, the message of this turn, True when the message goes to the user
CHATS = [
    ("a file change and the sign-in in this message", [wrote()], f"{SIGN_IN}\n\nThe page has a favicon.", True),
    ("the sign-in as a table", [wrote()], SIGN_IN_TABLE, True),
    ("the sign-in on one line", [wrote()], SIGN_IN.replace("\n", " "), True),
    ("Markdown marks around the labels", [wrote()], SIGN_IN.replace("git status:", "`git status`:").replace("Goal:", "**Goal:**"), True),
    ("an answer in angle brackets", [wrote()], SIGN_IN.replace("`index.html`", "<Button>"), True),
    ("the sign-in in an earlier message",[said(SIGN_IN), wrote()], "Done.", True),
    ("no file change", [said("The ticket is about an icon.")], "Which icon?", True),
    ("a file change and no sign-in", [wrote()], "The page has a favicon.", False),
    ("the user wrote the sign-in", [said(SIGN_IN, "user"), wrote()], "Done.", False),
    ("a tool printed the sign-in", [tool_output(SIGN_IN), wrote()], "Done.", False),
    ("half in an earlier message", [said(SIGN_IN[: SIGN_IN.index("4.")]), wrote()], SIGN_IN[SIGN_IN.index("4.") :], False),
    ("the empty form of the refusal", [wrote()], signInGate.FORM, False),
]


class SignInTest(unittest.TestCase):
    def test_a_message_after_a_file_change_needs_the_sign_in(self) -> None:
        for name, entries, message, passes in CHATS:
            with self.subTest(name):
                self.assertEqual(hold_reason(entries, message) == "", passes)

    def test_each_missing_or_empty_answer_is_named(self) -> None:
        for label in signInGate.LABELS:
            without = "\n".join(f"{other}: an answer" for other in signInGate.LABELS if other != label)

            for name, text in [("missing", without), ("empty", f"{label}:\n{without}"), ("only marks", f"{without}\n{label}: `...`")]:
                with self.subTest(f"{label}, {name}"):
                    self.assertIn(f"no answer to: {label}.", hold_reason([wrote()], text))

    def test_the_refusal_shows_the_form(self) -> None:
        self.assertIn(signInGate.FORM, hold_reason([wrote()]))

    def test_a_message_is_held_one_time_only(self) -> None:
        self.assertEqual(hold_reason([wrote()], stop_hook_active=True), "")


class FileChangeTest(unittest.TestCase):
    def test_only_a_write_to_a_project_file_counts(self) -> None:
        cases = [
            ("an edit", wrote(tool="Edit"), False),
            ("a notebook", wrote("a.ipynb", "NotebookEdit", "notebook_path"), False),
            ("a full path in the project", wrote(str(ROOT / "src/app/main.tsx")), False),
            ("a read", wrote(tool="Read"), True),
            ("a scratch file", wrote("/tmp/notes.txt"), True),
            ("a sibling folder with the same start", wrote(f"{ROOT}-notes/a.md"), True),
            ("a path that leaves the project", wrote("../a.md"), True),
        ]

        for name, entry, passes in cases:
            with self.subTest(name):
                self.assertEqual(hold_reason([entry]) == "", passes)


class NoAnswerTest(unittest.TestCase):
    def test_input_that_the_gate_cannot_read_holds_the_message(self) -> None:
        cases = [
            ("a number transcript_path", '{"transcript_path": 5}', "transcript_path is not a string"),
            ("a number message", '{"transcript_path": "a", "last_assistant_message": 5}', "last_assistant_message is not a string"),
            ("a missing transcript", '{"transcript_path": "/nonexistent/chat.jsonl"}', "/nonexistent/chat.jsonl"),
        ]

        for name, stdin_text, cause in cases:
            with self.subTest(name):
                self.assertIn(cause, reason_of(stdin_text))

    def test_input_that_cannot_say_a_message_was_held_does_not_hold(self) -> None:
        cases = [
            ("not JSON", "not json"),
            ("a list", "[]"),
            ("a bad field in a message that was held", '{"stop_hook_active": true, "last_assistant_message": null}'),
        ]

        for name, stdin_text in cases:
            with self.subTest(name):
                self.assertEqual(reason_of(stdin_text), "")

    def test_a_transcript_with_no_read_permission_holds_the_message(self) -> None:
        with tempfile.TemporaryDirectory() as directory:
            transcript = Path(directory) / "transcript.jsonl"
            transcript.write_text(json.dumps(wrote()) + "\n")
            transcript.chmod(0)

            self.assertIn(str(transcript), reason_of(json.dumps({"transcript_path": str(transcript)})))

    def test_a_cut_line_does_not_hide_a_later_file_change(self) -> None:
        with tempfile.TemporaryDirectory() as directory:
            transcript = Path(directory) / "transcript.jsonl"
            transcript.write_text('{"type": "assistant", "mess\n' + json.dumps(wrote()) + "\n")

            self.assertIn("no sign-in", reason_of(json.dumps({"transcript_path": str(transcript)})))


if __name__ == "__main__":
    unittest.main()
