#!/usr/bin/env bash
# Build antknl.sb3 from the source folders and make the archive reproducible.
# Identical sources now produce identical bytes, so a commit only shows a new
# .sb3 when the project actually changed.
set -euo pipefail

root="$(cd "$(dirname "$0")/.." && pwd)"
out="${1:-antknl.sb3}"

cd "$root"
fractch "$out" from . >/dev/null
python3 tools/sb3norm.py "$out"
