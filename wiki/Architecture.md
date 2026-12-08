# Architecture (top level → nitty gritty)

antknl is **one Fractch project** compiled to one `.sb3`. It is split into four
sprites plus a shared Stage. Everything is state in Stage variables and lists;
the sprites are stateless drivers over that shared state.

## The core invariant

> Stage owns **all** state. Kernel mutates it, Draw renders it, Terminal turns
> keys into it, Process workers advance it. No sprite keeps authoritative data
> in locals across frames.

This is why you can open the project in MistWarp, click the green flag, and the
whole OS comes up: the boot script lives in `Kernel`, but every table it needs
already exists on the Stage.

## Sprites

| Sprite | Script file | Role |
|---|---|---|
| **Stage** | `Stage/main.fractch` | ownership of every var/list, extension `use` lines, sprite decls, costumes |
| **Kernel** | `Kernel/main.fractch` | boot, scheduler, fs, shell, all `cmd_*` builtins, Rotur app, wm/gfx, config |
| **Draw** | `Draw/main.fractch` | pen renderer: boot backdrop, tty grid, top/status bars, OSK, gfx windows, browse |
| **Terminal** | `Terminal/main.fractch` | keyboard bridge: DOM/keylog → `kbd_*` queues, line editing, history |
| **Process** | `Process/main.fractch` | one clone per userspace task; runs on `sched_tick` |

## Boot sequence (what happens on green flag)

1. **Stage** runs first: declares vars/lists, `use` lines register extensions.
2. **Kernel** `when flag` → resets counters → `@boot_parse()` reads the boot
   cmdline/URL flags → `@layout()` computes the grid → `@tty_clear()` →
   `@kbd_reset()` → `@font_build()` → `@boot_conf()` loads `/etc/antknl.conf`
   → `@fs_reset()`, `@proc_reset()`, `@mem_reset()`, `@env_reset()` →
   `@disk_boot()` (users/passwords/vault) → `@disk_sync()` → login/`ask` →
   `@shell_loop()` → `@wm_init()` if `boot_window`.
3. **Draw** `when flag` → `@layout()`, paint boot backdrop, then forever loop
   renders whenever `tty_dirty` / `top_dirty` / `status_dirty` / `gfx_dirty`.
4. **Terminal** `when flag` → resets queue, then forever loop scans
   `keylog` + DOM keys into `kbd_*`.
5. **Process** `when flag` → hides; clones start on `create clone of myself`.

## Data flow per frame

```
keylog/DOM ──Terminal──► kbd_lines (line being typed) / kbd_osk (tokens)
                              │
                        Kernel @shell_loop
                              │  reads a line, @sh_run
                              ▼
                     sh_out / tty_log / fs_* / proc_*
                              │
                        Draw forever loop
                              │  tty_dirty → @draw_all
                              ▼
                        pen on the stage
```

The forever loops are separate hats; they run at 1200 fps because the project
forces turbo + hq pen + no misc limits in `@boot()`.

## Coordinate system

Pen draws in stage coordinates: x from `-stage_w/2` to `+stage_w/2`, y likewise.
`@layout()` derives the text grid from the stage size and `font_px`:

- `t_adv = 6 * t_px` (or `5 * t_px` with `cfg tight 1`)
- `t_line = 8 * t_px` (or `7 * t_px`)
- `t_top = stage_h/2 - t_bar_h` (top bar reserved)
- `t_status = 2 + 7*t_px - stage_h/2`
- `tty_cols = floor((stage_w/base - 4)/t_px)`, `tty_rows = floor((t_top - (t_status + osk + 7*t_px))/t_line)+1`
- `t_x0 = -(tty_cols * t_adv)/2`

In gfx mode `win_x/win_y` offset the whole grid so the window can move.

## Rendering model

`Draw` is immediate-mode: it repaints the glyph grid from `tty_log` whenever
`tty_dirty`. A "cell" is one character; a glyph is a 5x7 bitmap taken from the
`font` string (`@font_build` splits it into `font_rows`). Colours come from
`{n}` markers mapping into `t_pal`, and themes swap the whole palette.

## The gfx layer

`gfx_full` switches the renderer from the tty grid to a graphical path
(`@draw_gfx_wm`, `@draw_gfx_console_chrome`) that draws real rectangles, a
desktop, window borders, title bars, and text via `@gfx_text_at`. The desktop
is split into horizontal bands painted by up to 40 hidden Draw clones, each one
skipping a padded rectangle around the window so paint order cannot corrupt it.
The output
device (`gfxdev`) queues `gfx_op` commands that `@gfx_exec` runs. Text mode and
gfx mode are mutually exclusive renderers selected by `gfx_full`.

## Extension boundaries

Both the extension JS files are **real extensions** loaded by URL (`use "x"
from "https://sandisk.rotur.page/extensions/x.js"`). They must be written
against the Scratch extension API (classes with `getInfo()` and methods), not
free-form modules. See [Extensions-Deep](Extensions-Deep.md) for the block
surface of each.
