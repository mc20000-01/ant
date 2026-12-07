# Commands

## Core
- `help` — list commands
- `clear` — clear console
- `echo TEXT` — print text
- `history` — command history
- `exit` / `logout`

## Files / system
- `ls`, `cd`, `pwd`, `cat`, `mkdir`, `touch`, `rm`, `cp`, `mv`
- `ps`, `kill`, `time`, `sys`, `services`

## Config
- `cfg` — show config
- `cfg KEY VALUE` — set: `theme font tight wrap syntax osk quiet morelog css topbar image size/stage proxy proxyurl termurl/bridge`

## Network / host
- `term CMD...` — run host command via terminal bridge
- `browse URL` — fetch/render a page
- `render` — render helpers

## Window / gfx
- `window` — toggle window/gfx mode (graphical ant terminal)
- `gfx` — toggle gfx boot flag and enter window mode
- `gfxmode` / `fullgfx` — toggle full gfx rendering
- `gfxdev clear|pixel|rect|line|text ...` — gfx output device
- `termenter` / `wm` — host terminal window manager (SSH-like)

## Rotur
- `rotur` — hub
- `rotur login TOKEN` / `rotur logout` / `rotur whoami`
- `rotur feed [N]`, `rotur post TEXT...`, `rotur profile USER`
- `rotur docs [query]`
- `rotur claw [N]` / `rotur claw post TEXT...`
- `rotur originchats ...` (interactive client)
- `rotur native` — built-in extension-backed status

## Notes
- `#` starts a comment (unquoted).
- ANSI SGR color codes are translated for term/termenter output.
