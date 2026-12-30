#!/usr/bin/env python3
"""PreToolUse hook: refuse a write to a test file until the penno skill loads.

The lint rules and the other hooks refuse an incorrect test. None of them
teaches the shape of a correct one. This gate is the counterpart: it costs one
round trip and it puts the rules in context before the first test of a task.
skillGate.py holds the mechanism.
"""

import re
import sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).parent))
from skillGate import Gate, run  # noqa: E402

GATE = Gate(
    name="penno-skill-gate",
    skill="penno",
    files=re.compile(r"\.(?:test|spec)\.tsx?$|\.integration\.ts$"),
    reason="""Blocked: the penno skill is not loaded in this session.

Call Skill(penno) now. Then write the test against Penno's five axioms:
behavior and not structure, infrastructure alone touches the world, a green
test shows something, the failing test comes first, a test is read alone.

This is a gate, not a formality. The identical call is blocked again.""",
)


def main() -> int:
    return run(GATE)


if __name__ == "__main__":
    sys.exit(main())
