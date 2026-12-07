# Getting started

## Run it
Open the MistWarp play link from the README (pinned to a commit). For best results use Turbo mode and no frame limits.

## Build from source
```bash
bash tools/check.sh
bash tools/pack.sh antknl.sb3
```

`tools/pack.sh` runs `fractch antknl.sb3 from .` then normalises the archive for byte-reproducible builds.

## Project layout
- `Stage/main.fractch` — global vars, boot flags, extension imports.
- `Kernel/main.fractch` — shell, commands, wm, rotur, fs, services.
- `Draw/main.fractch` — pen renderer (text + gfx mode).
- `Terminal/main.fractch` — keyboard/input driver.
- `Process/main.fractch` — per-task worker clones.
- `extensions/` — JS extensions (loaded by URL).
- `assets/` — costumes/fonts used by the project.
- `tools/` — pack/check/lint scripts.
