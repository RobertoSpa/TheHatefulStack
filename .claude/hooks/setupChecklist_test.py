#!/usr/bin/env python3
"""Tests of setupChecklist. Run: python3 .claude/hooks/setupChecklist_test.py"""

import contextlib
import io
import os
import sys
import tempfile
import unittest
from pathlib import Path
from unittest.mock import patch

sys.path.insert(0, str(Path(__file__).parent))
import setupChecklist  # noqa: E402

REPO_ROOT = Path(__file__).resolve().parents[2]
WARNING = "Warning: no condition matches this step: "


def run_hook(readme, files=()):
    with tempfile.TemporaryDirectory() as directory:
        root = Path(directory)
        (root / "README.md").write_text(readme, encoding="utf-8")
        (root / "apps/api").mkdir(parents=True)
        for file in files:
            (root / file).parent.mkdir(parents=True, exist_ok=True)
            (root / file).write_text("x\n", encoding="utf-8")
        stdout = io.StringIO()
        environment = {"CLAUDE_PROJECT_DIR": directory}
        with (
            patch.dict(os.environ, environment),
            patch.object(setupChecklist, "LOG_PATH", root / "hook.log"),
            contextlib.redirect_stdout(stdout),
        ):
            setupChecklist.main()
        return stdout.getvalue().splitlines()


class ReadmeKeysTest(unittest.TestCase):
    def test_each_step_has_a_key_of_a_condition(self) -> None:
        steps = setupChecklist.open_steps(REPO_ROOT)
        keys = [setupChecklist.step_key(step) for step in steps]
        live = setupChecklist.conditions(REPO_ROOT)
        assert len(steps) > 0

        self.assertEqual(sorted(keys), sorted(live))


class StepOutputTest(unittest.TestCase):
    def test_reworded_step_with_its_key_prints(self) -> None:
        step = "`apps-api`: An API folder is there: add `dependency-cruiser`."

        lines = run_hook(f"# Project name\n\n- [ ] {step}\n")

        self.assertIn(f"- {step}", lines)

    def test_step_whose_condition_is_false_does_not_print(self) -> None:
        step = "`deploy-target-exists`: A deploy target exists: set the host."

        lines = run_hook(f"# Project name\n\n- [ ] {step}\n")

        self.assertEqual(lines, [])

    def test_step_with_no_key_prints_a_warning(self) -> None:
        step = "The folder `apps/api` exists: add `dependency-cruiser`."

        lines = run_hook(f"# Project name\n\n- [ ] {step}\n")

        self.assertEqual(lines, [f"{WARNING}{step}"])

    def test_step_with_an_unknown_key_prints_a_warning(self) -> None:
        step = "`no-such-condition`: A thing exists: do the work."

        lines = run_hook(f"# Project name\n\n- [ ] {step}\n")

        self.assertEqual(lines, [f"{WARNING}{step}"])

    def test_step_with_two_code_spans_before_a_colon_prints_a_warning(self) -> None:
        step = "`apps/api` and `apps/web`: the folders exist: add them."

        lines = run_hook(f"# Project name\n\n- [ ] {step}\n")

        self.assertEqual(lines, [f"{WARNING}{step}"])

    def test_checked_step_does_not_print(self) -> None:
        step = "`apps-api`: The folder `apps/api` exists: add `dependency-cruiser`."

        lines = run_hook(f"# Project name\n\n- [x] {step}\n")

        self.assertEqual(lines, [])


class SpecStepTest(unittest.TestCase):
    STEP = "`first-feature-has-spec`: The first feature has code: write `docs/spec.md`."

    def test_feature_code_with_no_spec_prints_the_spec_step(self) -> None:
        lines = run_hook(f"# Project name\n\n- [ ] {self.STEP}\n", ["src/app/main.ts"])

        self.assertIn(f"- {self.STEP}", lines)

    def test_feature_code_with_a_spec_does_not_print_the_spec_step(self) -> None:
        files = ["src/app/main.ts", "docs/spec.md"]

        lines = run_hook(f"# Project name\n\n- [ ] {self.STEP}\n", files)

        self.assertEqual(lines, [])

    def test_no_feature_code_does_not_print_the_spec_step(self) -> None:
        lines = run_hook(f"# Project name\n\n- [ ] {self.STEP}\n")

        self.assertEqual(lines, [])


if __name__ == "__main__":
    unittest.main()
