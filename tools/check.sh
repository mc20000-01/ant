#!/usr/bin/env bash
# Parse/lint every source file, then fail on list operations aimed at a custom
# block parameter or a local, which Scratch turns into a phantom list. The same
# check runs again on a freshly packed project.json, so a LIST field that names
# no real list cannot slip through the compiler either.
set -euo pipefail

root="$(cd "$(dirname "$0")/.." && pwd)"
cd "$root"

fractch check .
python3 tools/lint_lists.py .

tmp="$(mktemp "${TMPDIR:-/tmp}/antknl-check-XXXXXX.sb3")"
trap 'rm -f "$tmp"' EXIT
bash tools/pack.sh "$tmp" >/dev/null
python3 tools/lint_lists.py --sb3 "$tmp"
