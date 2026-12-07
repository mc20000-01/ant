# Rebuilding antknl from scratch

This is the end-to-end recipe. If you follow it in order you get the same
project the repo builds.

## 0. Tooling

- [fractch](https://...) — the Fractch→Scratch compiler (`fractch antknl.sb3 from .`)
- Node.js (for `tools/check.sh`, `tools/pack.sh`)
- MistWarp or TurboWarp to run the result (Turbo mode, no limits)

## 1. Project skeleton

```
antknl/
  Stage/main.fractch
  Kernel/main.fractch
  Draw/main.fractch
  Terminal/main.fractch
  Process/main.fractch
  extensions/            # JS extensions
  assets/                # bg.svg, blank.svg, font assets
  tools/check.sh
  tools/pack.sh
```

`fractch.json` (if present) maps sprites to folders. Each `main.fractch` is the
sprite script; shared declarations live in `Stage/main.fractch`.

## 2. Stage: declare all state

1. Add the `use` lines (built-ins first, then URL extensions).
2. Declare sprites: `sprite "Kernel" at 0,0 hidden;` etc.
3. Declare the costumes (`bg`, `blank`).
4. Declare **every** variable and list from [Stage](Stage.md). Start with the
   layout/font/tty groups; the rest can be added as you build each subsystem.
5. Paste the `font` string (95 glyphs × 7 rows) and `font_chars`.
6. Add the `_twconfig_` comment with turbo/hq/1200fps.

> Rule: nothing in Kernel/Draw/Terminal may `var` a global; if it is shared, it
> belongs on the Stage.

## 3. Draw: the renderer

1. `use "pen";`, set `t_ink/t_dim/t_bg`.
2. `when flag`: `setSize`, read `stage_w/stage_h` via `runtimeoptions`, `@wipe`,
   then the forever render loop.
3. Implement `@wipe`, `@draw_all`, `@draw_glyph`, `@draw_text_row`,
   `@draw_status`, `@draw_top`.
4. Add `@draw_osk`/`@osk_click`.
5. Add the gfx path: `@gfx_rect`, `@gfx_text_at`, `@gfx_exec`,
   `@draw_gfx_wm`, `@draw_gfx_console_chrome`.
6. Add browse helpers (`@web_hover`, `@draw_scrollbar`) and selection.

## 4. Terminal: input

1. `when flag`: `forever { @kbd_scan(); wait 0.02; }`.
2. Implement `@kbd_scan`, `@kbd_dom_scan`, `@kbd_dom_key`, `@kbd_type`,
   `@kbd_back`, `@kbd_enter`, `@kbd_hist`, `@kbd_scroll`.
3. `@kbd_reset` (in Kernel) builds the tables from `kbd_spec`.

## 5. Kernel: core then shell

1. Core helpers: `@substr`, `@idx`, `@trim`, `@starts`, list helpers.
2. Console: `@tty_clear`, `@tty_put`, `@tty_write`, `@emit`, `@emitln`,
   `@ansi_apply`.
3. Filesystem: `@fs_reset`, `@fs_add`, `@fs_resolve`, `@fs_read/write`,
   `@fs_mkdir/mkfile`, `@fs_rmtree`.
4. Memory/process: `@mem_*`, `@proc_*`, `@proc_spawn`, `@proc_sched`.
5. Environment: `@env_*`, `@sc`.
6. Shell: `@tokenize`, `@sh_scan`, `@sh_stage`, `@sh_run`, `@sh_dispatch`,
   `@shell_loop`, then each `cmd_*`.
7. Boot: `@boot_parse`, `@boot_size`, `@layout`, `@font_build`, `@boot`,
   `@sched_loop`.

## 6. Process sprite

1. `costume "blank"`.
2. `when flag` reset locals.
3. `when clone` read `spawn_*` handoff vars.
4. `when broadcast sched_tick` do the weighted work decrement.

## 7. Extensions

1. Write each JS as a Scratch extension (class + `getInfo()` + methods).
2. Host them where `use` can fetch with CORS.
3. Add `use` lines in Stage.

## 8. Rotur / termenter / gfx

1. `@rotur_*` pager + `cmd_rotur` subcommands.
2. `@wm_*` termenter panes + `@wm_loop`.
3. `cmd_window`/`cmd_gfx`/`cmd_gfxmode`/`cmd_gfxdev` and the Draw gfx blocks.
4. `cfg` proxy/term keys and `net.configure`.

## 9. Build

```bash
bash tools/check.sh          # parse + lint every source file
bash tools/pack.sh antknl.sb3 # fractch build + normalise for reproducibility
```

`check.sh` also unpacks the fresh `project.json` and fails on LIST fields that
name no declared list.

## 10. Verify

- Open the sb3 in MistWarp, green flag.
- Check: prompt appears, `ls`, `help`, `uname`, `ps`, `df`, `rotur`, `window`,
  `termenter`, `cfg show`.
- Confirm the build is byte-reproducible: run `pack.sh` twice, `sha256sum`.
- Check `/etc/antknl.conf` loads (`cfg show` shows sources).

## Pitfalls

- **Ternary `? :` is unsupported** — use `if/else`.
- **List writes** must target a real Stage list; `lint_lists` catches phantom
  lists from parameters/locals.
- **`t_px` geometry**: keep Kernel `@layout` and Draw in sync.
- **`roturEconomy`** lost credits; don't call removed blocks.
- **No `roturGroups`** built-in.
- **gfx clear ordering**: process `gfx_dirty` before the tty repaint, or the
  clear wipes text.
