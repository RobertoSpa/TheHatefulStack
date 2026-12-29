#!/usr/bin/env python3
"""Stop hook: hold a message to the user until the chat holds the sign-in.

The sign-in is the five answers of docs/agents/security.md. The gate starts
when the agent changed a project file. It then reads the message that the agent
sends, and each earlier message. One of them must hold each label with an
answer. The gate stops no file change, and it holds one message one time only.

The gate reads that an answer is there, and not that it is good. The user reads
the answers. The gate does not see a file change of a shell command or of a
subagent.

Exit 0 with no output = the message goes out. Exit 0 with a block = held.
"""

import json
import re
import sys
from datetime import datetime
from pathlib import Path

LOG = Path.home() / ".local" / "state" / "script-logs" / "sign-in-gate.log"
LOG_LINES_MAX = 2000
TRANSCRIPT_BYTES_MAX = 64 * 1024 * 1024

ROOT = Path(__file__).resolve().parents[2]
WRITE_TOOLS = ("Write", "Edit", "NotebookEdit")
PATH_FIELDS = ("file_path", "notebook_path")
TEXT_FIELDS = ("transcript_path", "last_assistant_message")

LABELS = ("Goal", "Test command", "Branch", "git status", "Files", "Worst outcome", "Stop condition")
LABEL = re.compile(r"\b(" + "|".join(LABELS) + r")[`*]*\s*[:|]", re.IGNORECASE)
LIST_NUMBER = re.compile(r"\s\d\.\s*$")
ANSWER = re.compile(r"\w")

FORM = """Sign-in
1. Goal: <the written goal>. Test command: <the command>
2. Branch: <the branch, not main>
3. git status: <what it showed before the first change>
4. Files: <the files that the task touches>. Worst outcome: <if the change is incorrect>
5. Stop condition: <what makes you stop and put a question to the user>"""
PLACEHOLDER = re.compile("|".join(re.escape(blank) for blank in re.findall(r"<[^<>]*>", FORM)))

REASON = f"""Send this message again with the sign-in at its top. Keep the rest of the message.

{FORM}

Keep each label word for word, or this gate does not see the answer. A table is also correct,
with one row for each of the {len(LABELS)} labels: {", ".join(LABELS)}. Each answer is the state that you saw, and not the word "done".
See "The sign-in" in docs/agents/security.md"""

NO_ANSWER = """The gate read no answer, and no answer is no-go (docs/agents/security.md).
The log is ~/.local/state/script-logs/sign-in-gate.log."""


def main() -> int:
    try:
        payload = json.load(sys.stdin)
    except json.JSONDecodeError as error:
        log(f"ERROR the payload is not JSON: {error}")

        return 0  # with no payload, the gate cannot see that it held this message before

    if not isinstance(payload, dict):
        log(f"ERROR the payload is a JSON {type(payload).__name__}, not an object")

        return 0

    if payload.get("stop_hook_active") is True:
        return 0  # the agent already got the reason in this turn

    problem = payload_problem(payload)

    if problem != "":
        hold(no_answer(problem))

        return 0

    reason = verdict(payload.get("transcript_path", ""), payload.get("last_assistant_message", ""))

    if reason != "":
        hold(reason)

    return 0


def payload_problem(payload: dict) -> str:
    """The cause when a field has no type that the gate can read, or ""."""
    assert isinstance(payload, dict)

    for field in TEXT_FIELDS:
        if not isinstance(payload.get(field, ""), str):
            return f"the payload field {field} is not a string"

    return ""


def verdict(transcript_path: str, message: str) -> str:
    """The reason to hold the message, or "" when it goes to the user."""
    assert isinstance(transcript_path, str)
    assert isinstance(message, str)

    path = Path(transcript_path).expanduser()

    if not path.is_file():
        return no_answer(f"the transcript path {transcript_path!r} names no file")

    try:
        file_changed, missing = read_chat(path, message)
    except OSError as error:
        return no_answer(f"the transcript {transcript_path!r} is unreadable: {error}")

    if not file_changed or not missing:
        return ""

    assert set(missing) <= set(LABELS)

    if len(missing) == len(LABELS):
        return f"Held: this chat changed a project file and has no sign-in.\n\n{REASON}"

    return f"Held: the sign-in has no answer to: {', '.join(missing)}.\n\n{REASON}"


def read_chat(path: Path, message: str) -> tuple[bool, list[str]]:
    """True when the agent changed a project file, and the labels with no answer in its most complete message."""
    assert path.is_file()

    file_changed = False
    fewest = unanswered(message)
    read = 0

    with path.open(errors="replace") as transcript:
        for line in transcript:
            read += len(line)

            if read > TRANSCRIPT_BYTES_MAX:
                log("WARN transcript over budget")

                return False, fewest  # a transcript this long outlived the gate

            for block in agent_blocks(line):
                file_changed = file_changed or changes_project_file(block)

                if block.get("type") == "text":
                    fewest = min(fewest, unanswered(str(block.get("text", ""))), key=len)

    assert len(fewest) <= len(LABELS)

    return file_changed, fewest


def agent_blocks(line: str) -> list[dict]:
    """The content blocks that the agent wrote on one transcript line, or [] for the user and for a tool."""
    assert isinstance(line, str)

    if '"assistant"' not in line:
        return []

    try:
        entry = json.loads(line)
    except json.JSONDecodeError:
        return []  # a cut line proves nothing

    if not isinstance(entry, dict) or entry.get("type") != "assistant":
        return []

    message = entry.get("message")
    content = message.get("content") if isinstance(message, dict) else None

    if not isinstance(content, list):
        return []

    return [block for block in content if isinstance(block, dict)]


def changes_project_file(block: dict) -> bool:
    """True for a write call on a path in this project. A scratch file and a memory are not files of the task."""
    assert ROOT.is_absolute()

    if block.get("type") != "tool_use" or block.get("name") not in WRITE_TOOLS:
        return False

    arguments = block.get("input")

    if not isinstance(arguments, dict):
        return False

    paths = [str(arguments[field]) for field in PATH_FIELDS if arguments.get(field)]
    assert len(paths) <= len(PATH_FIELDS)

    return any((ROOT / path).resolve().is_relative_to(ROOT) for path in paths)


def unanswered(text: str) -> list[str]:
    """The labels that have no answer in this text. An answer ends where the next label starts."""
    _before, *pieces = LABEL.split(text)
    answered = set()

    for label, answer in zip(pieces[0::2], pieces[1::2], strict=True):
        if ANSWER.search(LIST_NUMBER.sub("", PLACEHOLDER.sub("", answer))):
            answered.add(label.lower())

    assert len(answered) <= len(LABELS)

    return [label for label in LABELS if label.lower() not in answered]


def no_answer(cause: str) -> str:
    assert cause
    assert "\n" not in cause

    return f"Held: {cause}.\n\n{NO_ANSWER}"


def hold(reason: str) -> None:
    assert reason.startswith("Held: ")
    assert len(reason) > len("Held: ")

    log(f"HOLD {reason.splitlines()[0]}")
    json.dump({"decision": "block", "reason": reason}, sys.stdout)


def log(message: str) -> None:
    assert message

    try:
        LOG.parent.mkdir(parents=True, exist_ok=True)
        with LOG.open("a") as handle:
            handle.write(f"{datetime.now().isoformat(timespec='seconds')} {message.rstrip()}\n")
        lines = LOG.read_text().splitlines()
        if len(lines) > LOG_LINES_MAX:
            LOG.write_text("\n".join(lines[-LOG_LINES_MAX:]) + "\n")
    except OSError:
        pass  # logging must never break the hook


if __name__ == "__main__":
    sys.exit(main())
