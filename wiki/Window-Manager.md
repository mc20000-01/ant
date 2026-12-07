# Window manager and gfx

## Modes
- **Text mode**: classic console rendering (Draw paints the tty grid).
- **Window/gfx mode** (`window`): full graphical mode rendering the ant terminal with top bar + bottom app launcher/pinned bar.
- **Termenter** (`termenter`/`wm`): host-terminal window manager (SSH-like) with terminal/browse/rotur panes.

## Controls (termenter)
- F1 launcher, F2 terminal, F3 browse, F4 rotur, F5 minimize, F6 close, F7 split, F8 quit
- Escape returns to desktop/launcher

## Gfx device
`gfxdev` provides a simple output device protocol: `clear`, `pixel`, `rect`, `line`, `text`. Draw executes queued ops.

## Design notes
- Window mode resizes stage to viewport (doubles when <=1000px per side) and uses `font_px=1`.
- Text rendering remains available in gfx mode via glyph drawing.
- True draggable multi-window child windows are incremental work on top of this foundation.
