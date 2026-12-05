#!/usr/bin/env bash
# Parse/lint every source file, then fail on list operations aimed at a custom
# block parameter or a local, which Scratch turns into a phantom list.
set -euo pipefail

root="$(cd "$(dirname "$0")/.." && pwd)"
cd "$root"

fractch check .
python3 tools/lint_lists.py .
