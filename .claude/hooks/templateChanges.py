#!/usr/bin/env python3
"""Print the template changes that this project has not taken."""

import json
import os
import signal
import subprocess
import sys
from datetime import datetime
from pathlib import Path

LOG_LINES_MAX = 2000
LOG_PATH = Path.home() / ".local/state/script-logs/templateChanges.log"
COMMAND = ("node", "scripts/template.ts", "changes")
LIMIT_SECONDS = 10
STOP_SECONDS = 2
NO_CHANGES = "No template changes."


def log(message):
    assert isinstance(message, str)
    assert len(message) > 0
    try:
        LOG_PATH.parent.mkdir(parents=True, exist_ok=True)
        lines = []
        if LOG_PATH.exists():
            lines = LOG_PATH.read_text(encoding="utf-8").splitlines()
        lines.extend(f"{datetime.now().isoformat(timespec='seconds')} {message}".splitlines())
        LOG_PATH.write_text("\n".join(lines[-LOG_LINES_MAX:]) + "\n", encoding="utf-8")
    except OSError as error:
        print(f"templateChanges: log failed: {error}", file=sys.stderr)


def warn(cause, detail):
    assert len(cause) > 0
    assert "\n" not in cause
    log(f"ERROR {cause} {detail}")
    print(f"Warning: the template changes are unknown. {cause} The log is {LOG_PATH}.")


def has_stamp(root):
    assert isinstance(root, Path)
    manifest = json.loads((root / "package.json").read_text(encoding="utf-8"))
    if not isinstance(manifest, dict):
        return False
    return isinstance(manifest.get("templateCommit"), str)


def stop(process):
    """Stop node and the git fetch below it. SIGTERM lets git delete its lock files."""
    assert process.pid > 1
    assert process.pid != os.getpgrp()
    for stop_signal in (signal.SIGTERM, signal.SIGKILL):
        try:
            os.killpg(process.pid, stop_signal)
            process.communicate(timeout=STOP_SECONDS)
        except ProcessLookupError:
            return
        except subprocess.TimeoutExpired:
            continue
        return
    log("ERROR a process of the template fetch did not stop")


def print_changes(root):
    assert isinstance(root, Path)
    assert LIMIT_SECONDS > 0
    process = subprocess.Popen(
        COMMAND,
        cwd=root,
        stdin=subprocess.DEVNULL,
        stdout=subprocess.PIPE,
        stderr=subprocess.PIPE,
        text=True,
        encoding="utf-8",
        errors="replace",
        start_new_session=True,
    )
    try:
        stdout, stderr = process.communicate(timeout=LIMIT_SECONDS)
    except subprocess.TimeoutExpired:
        stop(process)
        warn(f"The command stopped at the limit of {LIMIT_SECONDS} seconds.", " ".join(COMMAND))
        return
    if process.returncode != 0:
        warn("The command `pnpm template:changes` failed.", stderr.strip())
        return
    changes = stdout.strip()
    if changes in ("", NO_CHANGES):
        log("no template changes")
        return
    log(f"{len(changes.splitlines())} template changes")
    print("Template changes that this project has not taken, newest first:")
    print(changes)


def main():
    root = Path(os.environ.get("CLAUDE_PROJECT_DIR", "."))
    assert isinstance(root, Path)
    try:
        if has_stamp(root):
            print_changes(root)
    except (OSError, ValueError) as error:
        warn("The hook stopped on an error.", str(error))
    return 0


if __name__ == "__main__":
    sys.exit(main())
