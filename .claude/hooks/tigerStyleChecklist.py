#!/usr/bin/env python3
"""PostToolUse hook: show the checklist of the tiger-style skill after a code write.

tigerStyleGate.py proves that the skill loaded one time. A long session moves
the rules out of view, so this hook repeats the short form next to the change.
In one chat, one file gets one checklist in 5 minutes. The log is the record of that.

Exit 0 always. The checklist is context and not an error.
"""

import json
import sys
from datetime import datetime
from pathlib import Path

sys.path.insert(0, str(Path(__file__).parent))
from tigerStyleGate import CODE  # noqa: E402

LOG = Path.home() / ".local" / "state" / "script-logs" / "tiger-style-checklist.log"
LOG_LINES_MAX = 2000
# No source gives this value for the wait between two checklists of one file.
WAIT_SECONDS = 300

CHECKLIST = """The write is applied. Compare it with the tiger-style rules, and correct each violation now:
- No recursion. Each loop, queue, and retry has a limit.
- Each `if` faces the other case with code or an assertion. State an invariant positively.
- Two or more assertions per function: preconditions at the top, postconditions before the return. Split a compound assertion.
- An assertion crashes on a programmer error. An expected failure gets its own code path.
- An index, a count, and a size are three different types. Say if a division rounds down, rounds up, or is exact.
- Each error path has code. No empty catch.
- Pass each option of a library function at the call site.
If the change obeys each line, continue and write nothing about it."""


def main(now: datetime) -> int:
    assert WAIT_SECONDS > 0

    write = write_of(sys.stdin.read())

    if not CODE.search(write):
        return 0

    if was_shown(write, now):
        return 0

    record(f"{now.isoformat(timespec='seconds')} {write}")
    json.dump({"hookSpecificOutput": {"hookEventName": "PostToolUse", "additionalContext": CHECKLIST}}, sys.stdout)

    return 0


def write_of(stdin_text: str) -> str:
    """The chat, or the subagent, and the file that it wrote. An empty text when the payload names no file."""
    assert isinstance(stdin_text, str)

    try:
        payload = json.loads(stdin_text)
    except json.JSONDecodeError:
        return ""  # the write is applied, so there is nothing to refuse

    tool_input = payload.get("tool_input") if isinstance(payload, dict) else None
    path = tool_input.get("file_path") if isinstance(tool_input, dict) else None

    if not isinstance(path, str):
        return ""

    return f"{payload.get('agent_id') or payload.get('session_id')} {path}"


def was_shown(write: str, now: datetime) -> bool:
    """True when the log has a checklist of this write inside the wait."""
    assert write

    try:
        lines = LOG.read_text().splitlines()
    except OSError:
        return False  # no log shows no checklist

    for line in reversed(lines[-LOG_LINES_MAX:]):
        stamp, _, shown = line.partition(" ")

        if shown != write:
            continue

        try:
            return (now - datetime.fromisoformat(stamp)).total_seconds() < WAIT_SECONDS
        except ValueError:
            return False  # a broken line shows no checklist

    return False


def record(line: str) -> None:
    assert line
    assert "\n" not in line

    try:
        LOG.parent.mkdir(parents=True, exist_ok=True)
        with LOG.open("a") as handle:
            handle.write(line + "\n")
        lines = LOG.read_text().splitlines()
        if len(lines) > LOG_LINES_MAX:
            LOG.write_text("\n".join(lines[-LOG_LINES_MAX:]) + "\n")
    except OSError:
        pass  # logging must never break the hook


if __name__ == "__main__":
    sys.exit(main(datetime.now()))
