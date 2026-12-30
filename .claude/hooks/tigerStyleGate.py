#!/usr/bin/env python3
"""PreToolUse hook: refuse a write to a code file until the tiger-style skill loads.

`pnpm limits` measures the 5 numeric limits. This gate puts the rules that no
tool can measure in context before the first code of a task. skillGate.py holds
the mechanism.
"""

import re
import sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).parent))
from skillGate import Gate, run  # noqa: E402

CODE = re.compile(r"\.(?:[jt]sx?|[cm][jt]s|py)$")

GATE = Gate(
    name="tiger-style-gate",
    skill="tiger-style",
    files=CODE,
    reason="""Blocked: the tiger-style skill is not loaded in this session.

Call Skill(tiger-style) now. Then compare the change with its rules on control
flow, function shape, assertions, naming, and error paths, and write it again.

This is a gate, not a formality. The identical call is blocked again.""",
)


def main() -> int:
    return run(GATE)


if __name__ == "__main__":
    sys.exit(main())
