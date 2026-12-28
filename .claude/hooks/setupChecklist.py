#!/usr/bin/env python3
"""Print the setup steps of README.md whose condition is true right now."""

import os
import re
import subprocess
import sys
from itertools import islice
from pathlib import Path

LOG_LINES_MAX = 2000
LOG_PATH = Path.home() / ".local/state/script-logs/setupChecklist.log"
SOURCE_FILES_MAX = 5000
STEP_PREFIX = "- [ ] "
DEPLOY_FILES = ("vercel.json", ".vercel", "netlify.toml", "wrangler.toml", "fly.toml")
MIGRATION_FILES = ("supabase/migrations", "firestore.rules")
GITHUB_REMOTE = re.compile(r"github\.com[:/](?P<repository>[^/]+/[^/]+?)(?:\.git)?/?$", re.IGNORECASE)
TEMPLATE_REPOSITORY = "robertospa/thehatefulstack"


def log(message):
    assert isinstance(message, str)
    assert len(message) > 0
    LOG_PATH.parent.mkdir(parents=True, exist_ok=True)
    lines = []
    if LOG_PATH.exists():
        lines = LOG_PATH.read_text(encoding="utf-8").splitlines()
    lines.append(message)
    kept = lines[-LOG_LINES_MAX:]
    assert len(kept) <= LOG_LINES_MAX
    LOG_PATH.write_text("\n".join(kept) + "\n", encoding="utf-8")


def source_files(root):
    assert isinstance(root, Path)
    source = root / "src"
    if not source.is_dir():
        return []
    found = islice(source.rglob("*.ts*"), SOURCE_FILES_MAX)
    files = [path for path in found if path.suffix in (".ts", ".tsx")]
    assert len(files) <= SOURCE_FILES_MAX
    return files


def stryker_floor_is_default(root):
    assert isinstance(root, Path)
    config = root / "stryker.config.mjs"
    if not config.is_file():
        return False
    text = config.read_text(encoding="utf-8")
    assert len(text) > 0
    return re.search(r"\bbreak:\s*60\b", text) is not None


def readme_title_is_default(root):
    assert isinstance(root, Path)
    readme = root / "README.md"
    if not readme.is_file():
        return False
    text = readme.read_text(encoding="utf-8")
    assert len(text) >= 0
    return text.startswith("# Project name")


def package_lacks(root, name):
    assert isinstance(root, Path)
    assert len(name) > 0
    package = root / "package.json"
    if not package.is_file():
        return True
    text = package.read_text(encoding="utf-8")
    assert len(text) > 0
    return f'"{name}"' not in text


def routes_are_empty(root, file):
    assert isinstance(root, Path)
    assert file.endswith(".yaml")
    path = root / file
    if not path.is_file():
        return False
    lines = path.read_text(encoding="utf-8").splitlines()
    body = [line for line in lines if line.strip() and not line.startswith("#")]
    assert len(body) <= len(lines)
    return body == ["[]"]


def ui_primitives(root):
    assert isinstance(root, Path)
    directory = root / "src/shared/ui"
    if not directory.is_dir():
        return []
    found = list(islice(directory.rglob("*.tsx"), SOURCE_FILES_MAX))
    assert len(found) <= SOURCE_FILES_MAX
    return found


def page_files(root):
    assert isinstance(root, Path)
    directory = root / "src/pages"
    if not directory.is_dir():
        return []
    found = list(islice(directory.rglob("*.tsx"), SOURCE_FILES_MAX))
    assert len(found) <= SOURCE_FILES_MAX
    return found


def bundle_route_stages(root):
    assert isinstance(root, Path)
    path = root / "bundle/policy.yaml"
    if not path.is_file():
        return []
    lines = path.read_text(encoding="utf-8").splitlines()
    # A route record indents its stage by four spaces. The top-level block stage: has none.
    stages = [line.split(":", 1)[1].strip().strip("'\"") for line in lines if line.startswith("    stage:")]
    assert len(stages) <= len(lines)
    return stages


def deploy_target_exists(root):
    assert isinstance(root, Path)
    found = [name for name in DEPLOY_FILES if (root / name).exists()]
    assert len(found) <= len(DEPLOY_FILES)
    return len(found) > 0


def data_kind_is_none(root):
    """True when the kind line of the data block, and not of the server block, is none."""
    assert isinstance(root, Path)
    policy = root / "exposure/policy.yaml"
    if not policy.is_file():
        return False
    lines = policy.read_text(encoding="utf-8").splitlines()
    assert len(lines) > 0
    block = ""
    for line in lines:
        if line and not line.startswith((" ", "#")):
            block = line.split(":", 1)[0]
        if block == "data" and line.startswith("  kind:"):
            return line.split(":", 1)[1].strip() == "none"
    return False


def migration_exists(root):
    assert isinstance(root, Path)
    found = [name for name in MIGRATION_FILES if (root / name).exists()]
    assert len(found) <= len(MIGRATION_FILES)
    return len(found) > 0


def github_repository_is_own(root):
    """True when origin is a GitHub repository that is not the template."""
    assert isinstance(root, Path)
    command = ["git", "-C", str(root), "config", "--get", "remote.origin.url"]
    result = subprocess.run(command, capture_output=True, text=True, check=False)
    found = GITHUB_REMOTE.search(result.stdout.strip())
    if found is None:
        return False
    repository = found["repository"].lower()
    assert "/" in repository
    return repository != TEMPLATE_REPOSITORY


def absent_with_code(path, sources):
    assert isinstance(path, Path)
    assert len(sources) <= SOURCE_FILES_MAX
    if len(sources) == 0:
        return False
    return not path.exists()


def conditions(root):
    assert isinstance(root, Path)
    sources = source_files(root)
    screens = [path for path in sources if path.suffix == ".tsx"]
    assert len(screens) <= len(sources)
    live = {
        "github-security-updates": github_repository_is_own(root),
        "walking-skeleton": readme_title_is_default(root) and len(sources) > 0,
        "domain-has-a-name": absent_with_code(root / "CONTEXT.md", sources),
        "first-feature-has-code": absent_with_code(root / "graphify-out", sources),
        "first-feature-has-spec": absent_with_code(root / "docs/spec.md", sources),
        "first-screen-renders": not (root / "DESIGN.md").is_file()
        and len(screens) > 0,
        "apps-api": (root / "apps/api").is_dir(),
        "first-module-has-logic": stryker_floor_is_default(root)
        and len(sources) > 0,
        "first-route-renders": routes_are_empty(root, "a11y/routes.yaml")
        and len(page_files(root)) > 0,
        "first-route-has-no-safe-mode": routes_are_empty(
            root, "resilience/routes.yaml"
        )
        and len(page_files(root)) > 0,
        "first-page-ships": len(bundle_route_stages(root)) > 0
        and not any(stage in ("measured", "released") for stage in bundle_route_stages(root))
        and len(page_files(root)) > 0,
        "deploy-target-exists": deploy_target_exists(root),
        "first-migration-exists": migration_exists(root) and data_kind_is_none(root),
        "first-interactive-component-exists": package_lacks(root, "axe-core")
        and len(ui_primitives(root)) > 0,
        "palette-is-complete": package_lacks(root, "apca-w3")
        and (root / "DESIGN.md").is_file(),
        "ui-holds-a-primitive": package_lacks(
            root, "@guidepup/virtual-screen-reader"
        )
        and len(ui_primitives(root)) > 0,
    }
    assert len(live) == 16
    return live


def open_steps(root):
    assert isinstance(root, Path)
    readme = root / "README.md"
    if not readme.is_file():
        return []
    lines = readme.read_text(encoding="utf-8").splitlines()
    steps = [line[len(STEP_PREFIX) :] for line in lines if line.startswith(STEP_PREFIX)]
    assert len(steps) <= len(lines)
    return steps


def step_key(step):
    assert isinstance(step, str)
    if not step.startswith("`"):
        return None
    end = step.find("`: ", 1)
    if end == -1:
        return None
    key = step[1:end]
    if "`" in key:
        return None
    assert len(key) < len(step)
    return key


def open_steps_by_match(root):
    assert isinstance(root, Path)
    live = conditions(root)
    steps = open_steps(root)
    applying = [step for step in steps if live.get(step_key(step)) is True]
    unmatched = [step for step in steps if step_key(step) not in live]
    assert len(applying) + len(unmatched) <= len(steps)
    return applying, unmatched


def main():
    root = Path(os.environ.get("CLAUDE_PROJECT_DIR", "."))
    assert isinstance(root, Path)
    try:
        applying, unmatched = open_steps_by_match(root)
    except OSError as error:
        log(f"error: {error}")
        return 0
    assert isinstance(applying, list)
    assert isinstance(unmatched, list)
    log(f"{len(applying)} steps apply, {len(unmatched)} steps match no condition")
    for step in unmatched:
        print(f"Warning: no condition matches this step: {step}")
    if len(applying) == 0:
        return 0
    print("Setup steps of README.md that apply now:")
    for step in applying:
        print(f"- {step}")
    print("Do the step, or make an issue for it. Then write its check.")
    return 0


if __name__ == "__main__":
    sys.exit(main())
