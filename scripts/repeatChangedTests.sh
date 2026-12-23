#!/usr/bin/env bash
set -euo pipefail

RUNS=10
SINCE="${1:-HEAD}"
# The include patterns of the client and server projects in vite.config.ts.
PATTERNS=(
  ':(glob)src/**/*.test.tsx'
  ':(glob)src/**/*.spec.tsx'
  ':(glob)src/**/*.test.ts'
  ':(glob)src/**/*.spec.ts'
  ':(glob)scripts/**/*.test.ts'
  ':(glob)scripts/**/*.spec.ts'
  ':(glob)eslint-rules/**/*.test.js'
  ':(glob)eslint-rules/**/*.spec.js'
)

changed=$(git -c core.quotePath=false diff --name-only --diff-filter=d --merge-base "$SINCE" -- "${PATTERNS[@]}")
untracked=$(git -c core.quotePath=false ls-files --others --exclude-standard -- "${PATTERNS[@]}")
files=()
while IFS= read -r file; do
  files+=("$file")
done < <(printf '%s\n%s\n' "$changed" "$untracked" | sed '/^$/d' | sort -u)

if [ "${#files[@]}" -eq 0 ]; then
  echo "No changed test file since $SINCE."
  exit 0
fi

run=1
while [ "$run" -le "$RUNS" ]; do
  pnpm exec vitest run --sequence.shuffle \
    --project client --project server --passWithNoTests "${files[@]}"
  run=$((run + 1))
done
