# Boot flags

Flags can be set via URL query params or boot cmdline.

| Flag | Meaning |
|---|---|
| `window=1` / `wm=1` / `bootflag` | launch window manager on boot (graphical console only) |
| `gfx=1` | graphics mode (implies window mode) |
| `gfxmode=1` / `fullgfx=1` | full gfx rendering mode |
| `tui=1` | text-only console mode |
| `slowboot=1` | restore the old multi-second cinematic boot pacing (default `0` = under a second to the prompt) |
| `osk=1` | on-screen keyboard |
| `font=N` | font size (`1`, `1.5`, `2`, `3`) |
| `theme=NAME` | color theme (mint, charcoal, etc.) |
| `size=WxH` | stage size |
| `quiet=1` | suppress boot noise |
| `morelog=1` | verbose logging |
| `css=1` | page CSS/colors |
| `topbar=1` | top bar on/off |
| `wrap=1` | line wrap |
| `syntax=1` | syntax highlighting |

Notes:
- `termenter` command enters a host terminal (SSH-like). `window` toggles window/gfx mode.
- Window mode auto-sizes stage to viewport (doubles when <= 1000px per side).
