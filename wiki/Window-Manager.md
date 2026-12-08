# Window manager and gfx

## Modes
- **Text mode**: classic console rendering (Draw paints the tty grid).
- **Window/gfx mode** (`window`): graphical desktop with a terminal frame above a launcher dock (**term**, **browse**, **rotur**, **files**). The dock buttons open real app windows with their own title bars, minimize/close controls and resize grip; `d browse [--render] [URL]`, `d rotur`, `d files` and `d term` open the same windows from the shell.
- **Browse window**: back/forward/reload/home, and a clickable URL bar with caret editing (click to place the caret; Left/Right/Home/End move it, Backspace/Delete edit around it, Enter to go, Escape to leave). While browse is the front window, Ctrl+L (Ctrl+Shift+L if the host reserves Ctrl+L) or Alt+D focuses the bar with the URL selected, Ctrl+R reloads, and Alt+Left/Right (or Ctrl+[ / Ctrl+]) go back/forward. An **R** button toggles render mode. The render iframe is kept over the window's content rectangle, not the whole stage, and follows drag/resize/minimize/focus.
- **Termenter** (`termenter`/`wm`): host-terminal window manager (SSH-like) with terminal/browse/rotur panes.

## Controls (termenter)
- F1 launcher, F2 terminal, F3 browse, F4 rotur, F5 minimize, F6 close, F7 split, F8 quit
- Escape returns to desktop/launcher

## Gfx device
`gfxdev` provides a simple output device protocol: `clear`, `pixel`, `rect`, `line`, `text`. Draw executes queued ops.

## Design notes
- Window mode resizes stage to viewport (doubles when <=1000px per side) and uses `font_px=1`.
- Text rendering remains available in gfx mode via glyph drawing.
- Desktop windows: the terminal keeps `win_*`; browse/rotur/files use `app_*` lists (position, size, z-order, minimize frame). App windows are clamped above the dock and painted after the terminal, so terminal row updates never draw over them.
- Browse keeps its DOM iframe in sync through `app_iframe_need`: Draw compares the content rectangle and z-order, and the shell loop calls `@app_iframe_fit` to place or hide it with EvalPlus (`MistiumEval.cmdBlock`, which evaluates in the page and catches errors).
- The console reflows `tty_log` at the new width when the terminal frame is resized.
