"""The one gate of each hook that refuses a write until a skill loads.

A hook file gives the skill, the files, and the reason. This module reads the
payload and the transcript.

The proof is the transcript, which only grows. One scan that finds the skill
holds for the whole session. Nothing is written after a denial, because a mark
that a denial clears lets the identical retry through.

Exit 0 = allowed or not a gated write. Exit 0 with a deny payload = blocked.
"""

import json
import re
import sys
from dataclasses import dataclass
from datetime import datetime
from pathlib import Path

LOG_FOLDER = Path.home() / ".local" / "state" / "script-logs"
LOG_LINES_MAX = 2000
TRANSCRIPT_BYTES_MAX = 64 * 1024 * 1024
WRITE_TOOLS = ("Write", "Edit", "NotebookEdit")


@dataclass(frozen=True)
class Gate:
    name: str
    skill: str
    files: re.Pattern[str]
    reason: str

    def __post_init__(self) -> None:
        assert self.skill
        assert self.reason.startswith("Blocked: ")

    def log(self, message: str) -> None:
        path = LOG_FOLDER / f"{self.name}.log"

        try:
            path.parent.mkdir(parents=True, exist_ok=True)
            with path.open("a") as handle:
                handle.write(message.rstrip() + "\n")
            lines = path.read_text().splitlines()
            if len(lines) > LOG_LINES_MAX:
                path.write_text("\n".join(lines[-LOG_LINES_MAX:]) + "\n")
        except OSError:
            pass  # logging must never break the hook


def run(gate: Gate) -> int:
    stamp = datetime.now().isoformat(timespec="seconds")

    try:
        payload = json.load(sys.stdin)
    except json.JSONDecodeError as error:
        gate.log(f"{stamp} BLOCK payload is not JSON: {error}")
        deny(no_answer(gate, f"the payload is not JSON: {error}"))

        return 0

    problem = payload_problem(payload)

    if problem != "":
        gate.log(f"{stamp} BLOCK {problem}")
        deny(no_answer(gate, problem))

        return 0

    if payload.get("tool_name", "") not in WRITE_TOOLS:
        return 0

    written = payload.get("tool_input", {}).get("file_path", "")

    if not gate.files.search(written):
        return 0

    reason = verdict(gate, payload.get("transcript_path", ""), payload.get("agent_id", ""))

    if reason == "":
        gate.log(f"{stamp} PASS {written}")

        return 0

    gate.log(f"{stamp} BLOCK {written}: {reason.splitlines()[0]} payload keys: {sorted(payload)}")
    deny(reason)

    return 0


def payload_problem(payload: object) -> str:
    """The cause when the payload has no shape that the gate can read, or ""."""
    if not isinstance(payload, dict):
        return f"the payload is a JSON {type(payload).__name__}, not an object"

    tool_input = payload.get("tool_input", {})

    if not isinstance(tool_input, dict):
        return "the payload field tool_input is not an object"

    if not isinstance(tool_input.get("file_path", ""), str):
        return "the payload field file_path is not a string"

    if not isinstance(payload.get("transcript_path", ""), str):
        return "the payload field transcript_path is not a string"

    if not isinstance(payload.get("agent_id", ""), str):
        return "the payload field agent_id is not a string"

    return ""


def verdict(gate: Gate, transcript_path: str, agent_id: str) -> str:
    """The deny reason for a gated write, or "" when a transcript shows the skill."""
    assert isinstance(transcript_path, str)
    assert isinstance(agent_id, str)

    path = Path(transcript_path).expanduser()

    if not path.is_file():
        return no_answer(gate, f"the transcript path {transcript_path!r} names no file")

    # The payload of a subagent names the transcript of its parent, and its own loads are in this file.
    own = path.with_suffix("") / "subagents" / f"agent-{agent_id}.jsonl"

    try:
        loaded = skill_is_in_transcript(gate, path) or (own.is_file() and skill_is_in_transcript(gate, own))
    except OSError as error:
        return no_answer(gate, f"the transcript {transcript_path!r} is unreadable: {error}")

    assert isinstance(loaded, bool)

    return "" if loaded else gate.reason


def skill_is_in_transcript(gate: Gate, path: Path) -> bool:
    assert path.is_file()

    read = 0
    load_ids: set[str] = set()

    with path.open(errors="replace") as transcript:
        for line in transcript:
            read += len(line)

            if read > TRANSCRIPT_BYTES_MAX:
                gate.log(f"{datetime.now().isoformat(timespec='seconds')} WARN transcript over budget")

                return True  # a transcript this long outlived the gate

            blocks = tool_blocks(line)
            load_ids.update(load_call_ids(gate.skill, blocks))

            if load_worked(blocks, load_ids):
                return True

    assert read >= 0

    return False


def tool_blocks(line: str) -> list[dict]:
    """The tool_use and tool_result blocks of one transcript line, or [] for chat text."""
    assert isinstance(line, str)

    if '"tool_' not in line:
        return []

    try:
        entry = json.loads(line)
    except json.JSONDecodeError:
        return []  # a truncated line proves nothing

    message = entry.get("message") if isinstance(entry, dict) else None
    content = message.get("content") if isinstance(message, dict) else None

    if not isinstance(content, list):
        return []

    return [block for block in content if isinstance(block, dict)]


def load_call_ids(skill: str, blocks: list[dict]) -> set[str]:
    """The ids of the calls that load the skill or read its file."""
    assert skill
    assert isinstance(blocks, list)

    ids = set()

    for block in blocks:
        arguments = block.get("input")

        if block.get("type") != "tool_use" or "id" not in block or not isinstance(arguments, dict):
            continue

        if block.get("name") == "Skill" and str(arguments.get("skill", "")).split(":")[-1] == skill:
            ids.add(str(block.get("id")))
        elif block.get("name") == "Read" and str(arguments.get("file_path", "")).endswith(f"/skills/{skill}/SKILL.md"):
            ids.add(str(block.get("id")))

    assert "None" not in ids

    return ids


def load_worked(blocks: list[dict], load_ids: set[str]) -> bool:
    """True when a load call of the skill got a result with no error."""
    assert isinstance(blocks, list)
    assert isinstance(load_ids, set)

    for block in blocks:
        if block.get("type") == "tool_result" and block.get("tool_use_id") in load_ids:
            if block.get("is_error") is not True:
                return True

    return False


def no_answer(gate: Gate, cause: str) -> str:
    assert cause
    assert "\n" not in cause

    return f"""Blocked: {cause}.

The gate read no answer, and no answer is no-go (docs/agents/security.md).
Correct the cause above. The log is ~/.local/state/script-logs/{gate.name}.log."""


def deny(reason: str) -> None:
    assert reason.startswith("Blocked: ")
    assert len(reason) > len("Blocked: ")

    json.dump(
        {
            "hookSpecificOutput": {
                "hookEventName": "PreToolUse",
                "permissionDecision": "deny",
                "permissionDecisionReason": reason,
            }
        },
        sys.stdout,
    )
