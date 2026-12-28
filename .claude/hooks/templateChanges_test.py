#!/usr/bin/env python3
"""Tests of templateChanges. Run: python3 .claude/hooks/templateChanges_test.py"""

import contextlib
import io
import json
import os
import shutil
import subprocess
import sys
import tempfile
import time
import unittest
from pathlib import Path
from unittest.mock import patch

sys.path.insert(0, str(Path(__file__).parent))
import templateChanges  # noqa: E402

REPO_ROOT = Path(__file__).resolve().parents[2]
TEMPLATE_URL = "https://github.com/RobertoSpa/TheHatefulStack.git"
SCRIPT_FILES = ("scripts/template.ts", "scripts/io.ts", "scripts/template/history.ts")
FIRST_SUBJECT = "feat: add the walking skeleton (#1)"
SECOND_SUBJECT = "fix(hooks): correct the merge gate (#2)"


def clean_environment(settings):
    # A clean environment keeps the GIT_DIR of a git hook away from the real repo.
    environment = {key: value for key, value in os.environ.items() if not key.startswith("GIT_")}
    environment["GIT_CONFIG_GLOBAL"] = os.devnull
    environment["GIT_CONFIG_COUNT"] = str(len(settings))
    for index, (key, value) in enumerate(settings):
        environment[f"GIT_CONFIG_KEY_{index}"] = key
        environment[f"GIT_CONFIG_VALUE_{index}"] = value
    return environment


def git(directory, *arguments):
    identity = [("user.name", "Test"), ("user.email", "test@example.com")]
    command = ["git", "-C", str(directory), *arguments]
    result = subprocess.run(command, env=clean_environment(identity), check=True, capture_output=True, text=True)
    return result.stdout.strip()


class TemplateChangesTest(unittest.TestCase):
    def setUp(self) -> None:
        directory = tempfile.TemporaryDirectory()
        self.addCleanup(directory.cleanup)
        self.template = Path(directory.name) / "template"
        self.clone = Path(directory.name) / "clone"
        self.log = Path(directory.name) / "hook.log"
        self.template.mkdir()
        self.clone.mkdir()
        git(self.template, "init", "--quiet", "--initial-branch=main")
        git(self.template, "commit", "--quiet", "--allow-empty", "--message", FIRST_SUBJECT)
        self.first = git(self.template, "rev-parse", "HEAD")
        git(self.template, "commit", "--quiet", "--allow-empty", "--message", SECOND_SUBJECT)
        self.second = git(self.template, "rev-parse", "HEAD")
        git(self.clone, "init", "--quiet")
        (self.clone / "node_modules").symlink_to(REPO_ROOT / "node_modules")
        for file in SCRIPT_FILES:
            (self.clone / file).parent.mkdir(parents=True, exist_ok=True)
            shutil.copy(REPO_ROOT / file, self.clone / file)

    def start_session(self, manifest, template_address=None):
        (self.clone / "package.json").write_text(manifest, encoding="utf-8")
        address = template_address or self.template.as_uri()
        settings = [(f"url.{address}.insteadOf", TEMPLATE_URL), ("protocol.ext.allow", "always")]
        environment = clean_environment(settings)
        environment["CLAUDE_PROJECT_DIR"] = str(self.clone)
        stdout = io.StringIO()
        with (
            patch.dict(os.environ, environment, clear=True),
            patch.object(templateChanges, "LOG_PATH", self.log),
            contextlib.redirect_stdout(stdout),
        ):
            self.assertEqual(templateChanges.main(), 0)
        return stdout.getvalue().splitlines()

    def test_stamp_before_a_merged_pull_request_names_that_pull_request(self) -> None:
        lines = self.start_session(json.dumps({"templateCommit": self.first}))

        self.assertEqual(lines[1:], [f"{self.second[:12]} {SECOND_SUBJECT}"])

    def test_stamp_at_the_newest_template_commit_prints_nothing(self) -> None:
        lines = self.start_session(json.dumps({"templateCommit": self.second}))

        self.assertEqual(lines, [])

    def test_package_with_no_stamp_prints_nothing(self) -> None:
        lines = self.start_session(json.dumps({"name": "template"}))

        self.assertEqual(lines, [])
        self.assertEqual(git(self.clone, "for-each-ref", "refs/template"), "")

    def test_package_that_does_not_parse_prints_one_warning_line(self) -> None:
        lines = self.start_session('{"templateCommit": ')

        self.assertEqual(len(lines), 1)
        self.assertTrue(lines[0].startswith("Warning: "), lines[0])

    def test_fetch_failure_prints_one_warning_line(self) -> None:
        lines = self.start_session(json.dumps({"templateCommit": self.first}), "file:///no/such/template")

        self.assertEqual(len(lines), 1)
        self.assertTrue(lines[0].startswith("Warning: "), lines[0])
        self.assertIn("/no/such/template", self.log.read_text(encoding="utf-8"))

    def test_missing_node_prints_one_warning_line(self) -> None:
        with patch.object(templateChanges, "COMMAND", ("no-such-node", "scripts/template.ts", "changes")):
            lines = self.start_session(json.dumps({"templateCommit": self.first}))

        self.assertEqual(len(lines), 1)
        self.assertTrue(lines[0].startswith("Warning: "), lines[0])

    def test_fetch_at_the_time_limit_stops_and_prints_one_warning_line(self) -> None:
        start = time.monotonic()
        with patch.object(templateChanges, "LIMIT_SECONDS", 1):
            lines = self.start_session(json.dumps({"templateCommit": self.first}), "ext::sleep 30")
        elapsed_seconds = time.monotonic() - start

        self.assertEqual(len(lines), 1)
        self.assertIn("limit of 1 seconds", lines[0])
        self.assertLess(elapsed_seconds, 10)


if __name__ == "__main__":
    unittest.main()
