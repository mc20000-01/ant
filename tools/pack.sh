#!/usr/bin/env bash
# Build antknl.sb3 from the source folders and make the archive reproducible.
# Third-party extensions are referenced by their own URL (extensionURLs);
# keylog.js lives in this repo and is embedded as a data URL.
set -euo pipefail

root="$(cd "$(dirname "$0")/.." && pwd)"
out="${1:-antknl.sb3}"

cd "$root"
fractch "$out" from . >/dev/null
python3 tools/sb3norm.py "$out"
