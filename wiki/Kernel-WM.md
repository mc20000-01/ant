# Window manager, termenter and gfx blocks

There are two related things:

1. **termenter** — a host-terminal window manager with panes (terminal, browse,
   Claw). Opened by `termenter` / `wm`.
2. **window / gfx mode** — flips the console renderer between the text tty and
   the graphical window mode (`gfx_full`). Toggled by `window`.

## termenter state

`wm_on`, `wm_split`, `wm_launcher`, `wm_lsel`, `wm_focus`, `wm_app`,
`wm_scr` (framed rows), `wm_task`. Terminal pane: `wm_term`, `wm_term_top`,
`wm_tfollow`, `wm_term_in`, `wm_hist`, `wm_hi`, `wm_cwd`. Browse pane:
`wm_web`, `wm_wtop`, `wm_wurl`, `wm_wtitle`, `wm_winput`, `wm_wedit`. Rotur
pane: `wm_rot`, `wm_rarg`, `wm_rtop`, `wm_rsel`, `wm_rmode`, `wm_rtitle`.

## termenter blocks

| Block | Purpose |
|---|---|
| `@wm_plain(p_s)` | strip markers to plain text |
| `@wm_fit(p_s, p_w)` | wrap/truncate to width |
| `@wm_th()` | text height |
| `@wm_term_add(p_s)` | append a host-terminal line (ANSI-aware) |
| `@wm_addtext(p_text)` | add text to the active pane |
| `@wm_appname()` | name of the focused app |
| `@wm_prep(p_th, p_bh)` | compute pane geometry |
| `@wm_content(p_app, p_row, p_rows, p_w)` | render one app's rows |
| `@wm_box(p_name, p_h, p_app, p_focus)` | draw a window box |
| `@wm_draw()` | paint the whole wm |
| `@wm_q(p_s)` | shell-quote |
| `@wm_show(p_out)` | print host output into the terminal pane |
| `@wm_cd(p_target)` | change host cwd |
| `@wm_exec()` | run `wm_term_in` on the host bridge |
| `@wm_web_add(p_text)` / `@wm_web_load(p_url)` | browse pane |
| `@wm_rotur_load()` / `@wm_rot_add(p_text)` / `@wm_rot_detail()` | Claw pane |
| `@wm_open(p_app)` | switch app |
| `@wm_term_key(p_k)` / `@wm_app_key(p_k)` / `@wm_key(p_k)` | key handling |
| `@wm_init(p_mode)` | allocate `wm_scr` and reset panes |
| `@wm_loop()` | the wm event loop |

### Keys
F1 launcher, F2 terminal, F3 browse, F4 rotur, F5 minimize, F6 close, F7 split,
F8 quit; Escape back.

## window / gfx blocks

| Block | Purpose |
|---|---|
| `@cmd_window()` | toggle `gfx_full`; sets `font_px=1`, `@layout`, force repaint |
| `@cmd_gfx()` | toggle `boot_gfx` and call window |
| `@cmd_gfxmode()` | toggle `gfx_full` only |
| `@cmd_gfxdev()` | queue a gfx output op |

### `@cmd_gfxdev()` protocol
- `clear [color]`
- `pixel x y [color]`
- `rect x y w h [color]`
- `line x1 y1 x2 y2 [color]`
- `text x y TEXT…`
Queued into `gfx_op`/`gfx_*` and executed by `@gfx_exec` in Draw.

## Renderer side (Draw)

- `@draw_gfx_console_chrome()` — draws the console window: background, border,
  title bar `antknl console`, minimize/close controls. The app-launcher buttons
  live in the desktop dock, not inside the terminal frame.
- `@draw_gfx_wm()` — draws the desktop (backdrop + grid), the terminal window
  with shadow, border, title bar `terminal`, controls, resize grip, then the
  `wm_term` text and the input line.
- `@gfx_rect(p_x1,p_y1,p_x2,p_y2,p_color)` — filled rectangle; large fills use 8px pen bands and thin rects a single stroke.
- `@gfx_text_at(p_x,p_y,p_text,p_color)` — glyph text.
- `@gfx_exec()` — pops one queued gfx op and runs it.

## Desktop apps (dock and `d`)

Window/gfx mode has a dock along the bottom edge and three detached GUI apps:

| id | app | window buffer |
|---|---|---|
| 1 | browse | `ab_url`, `ab_title`, `ab_lines`, `ab_lhref`, `ab_links`, `ab_top`, `ab_hist`, `ab_fwd`; URL bar `ab_focus`, `ab_edit`, `ab_sel`, caret `ab_caret`, view `ab_view`/`ab_vis`; render `ab_render`, `ab_frame_ok`; shortcuts `br_keys_ok` |
| 2 | rotur | reuses `rotur_rows`, `rotur_akind`, `rotur_aarg`, `rotur_body`, `rotur_sel`, `rotur_top`, `rotur_b_top` |
| 3 | files | `af_ino`, `af_path`, `af_lines`, `af_ino_row`, `af_dir_row`, `af_view`, `af_vlines` |

Window state is parallel lists in Stage: `app_on`, `app_x/y/w/h`, `app_min`,
`app_mw/mh/my`, `app_z` (paint order, `app_top` highest), plus `app_ev` /
`app_ev_row` for pointer events queued by Draw. `d browse [--render] [URL]`,
`d rotur`, `d files` and `d term` open the app in its own window from the shell
(turning window mode on first if needed) and return to the prompt. The dock
sends the same open events.

| Block | Purpose |
|---|---|
| `@app_open(p_id)` | mark a window open, raise it, request a repaint |
| `@ab_load(p_url)` / `@ab_follow(p_href)` / `@ab_back()` / `@ab_forward()` | browse window page buffer and history |
| `@ab_go(p_url)` | a new branch: clears forward history, then text or render load |
| `@ab_render_load(p_url)` / `@ab_render_toggle()` | real page in keylog's iframe, or back to text |
| `@app_iframe_fit()` | place/hide the render iframe over the browse window content |
| `@af_load(p_ino)` / `@af_row(p_row)` | file manager listing and viewer |
| `@app_rotur_row(p_row)` | select and activate a rotur row |
| `@apps_poll()` | drain `app_ev` from the shell input loop |
| `@cmd_detach()` | `d` command |

`@apps_poll()` only runs while the shell is waiting at the prompt, so pointer
events are handled between commands and a detached app never blocks the tty.

### Console reflow

`@tty_reflow()` rewraps `tty_log` when `tty_cols` changes (window resize, font
or stage change). It copies `{n}` markers and `[n]` link tokens whole, carries
style markers onto continuation rows, drops inline-image anchors, and
invalidates the row caches. Draw sets `tty_reflow` at the end of a resize drag;
`@layout` calls it directly for command-driven width changes.

## Services

`@cmd_services()` probes `proxy_url` (when `proxy_on`) and `bridge_url`, then
prints up/down and how to start each (`node tools/proxy.js --port 8787`,
terminal bridge on `:3050`).

## Host shell / JS / Python

- `@cmd_term()` — run a shell command; `term` alone enters the host shell.
- `@cmd_py()` — MistiumPython.
- `@cmd_js()` / `@cmd_js_text(p_code)` / `@js_is_stmt` / `@js_wrap` — EvalPlus `js`.
- `@cmd_git()` — githubAPI helpers.
