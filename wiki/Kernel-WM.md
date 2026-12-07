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
  title bar `antknl console`, minimize/close controls, and the bottom
  app-launcher/pinned bar.
- `@draw_gfx_wm()` — draws the desktop (backdrop + grid), the terminal window
  with shadow, border, title bar `terminal`, controls, resize grip, then the
  `wm_term` text and the input line.
- `@gfx_rect(p_x1,p_y1,p_x2,p_y2,p_color)` — filled rectangle via horizontal pen lines.
- `@gfx_text_at(p_x,p_y,p_text,p_color)` — glyph text.
- `@gfx_exec()` — pops one queued gfx op and runs it.

## Services

`@cmd_services()` probes `proxy_url` (when `proxy_on`) and `bridge_url`, then
prints up/down and how to start each (`node tools/proxy.js --port 8787`,
terminal bridge on `:3050`).

## Host shell / JS / Python

- `@cmd_term()` — run a shell command; `term` alone enters the host shell.
- `@cmd_py()` — MistiumPython.
- `@cmd_js()` / `@cmd_js_text(p_code)` / `@js_is_stmt` / `@js_wrap` — EvalPlus `js`.
- `@cmd_git()` — githubAPI helpers.
