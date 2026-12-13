# antknl

A Unix-style kernel for Fractch/MistWarp: a monolithic kernel with a real
scheduler, an inode-based filesystem, `/proc`, a page frame allocator, and a
shell (`frsh`) with 81 builtins - all written in `.fractch` and drawn on a
pen-rendered console. `uname` follows the POSIX shape (`sysname nodename
release version machine`) and `/etc/os-release`, `/etc/motd` and `/etc/issue`
carry the antknl identity.

Source: https://git.rotur.dev/SanDisk/ant (mirror: https://github.com/mc20000-01/ant)

## Play it

[antknl in MistWarp fullscreen, everything on](https://editor.mistwarp.org/fullscreen?project_url=https://sandisk.rotur.page/antknl.sb3&fps=1200&turbo&limitless&onscrkey=1&font=1.5&loginattemptuser=root&morelog=1&theme=mint&wrap=1&syntax=1&quiet=0&css=1&topbar=1&tui=0)

[antknl in MistWarp fullscreen, everything off](https://editor.mistwarp.org/fullscreen?project_url=https://sandisk.rotur.page/antknl.sb3&fps=1200&turbo&limitless&onscrkey=0&font=1.5&morelog=0&theme=charcoal&wrap=0&syntax=0&quiet=1&css=0&topbar=0&tui=0)

```
all on   https://editor.mistwarp.org/fullscreen?project_url=https://sandisk.rotur.page/antknl.sb3&fps=1200&turbo&limitless&onscrkey=1&font=1.5&loginattemptuser=root&morelog=1&theme=mint&wrap=1&syntax=1&quiet=0&css=1&topbar=1&tui=0
all off  https://editor.mistwarp.org/fullscreen?project_url=https://sandisk.rotur.page/antknl.sb3&fps=1200&turbo&limitless&onscrkey=0&font=1.5&morelog=0&theme=charcoal&wrap=0&syntax=0&quiet=1&css=0&topbar=0&tui=0
```

Both links open the build pinned by commit (`9d2d2fb`), not `main`, with 1200 fps,
turbo and no limits. The pin matters: raw.githubusercontent has kept serving an
older `main/antknl.sb3` after a push, so a `main` URL can load stale bytes from a
CDN edge or the browser cache. A commit-pinned URL changes with every build, so
there is nothing to go stale - the same link always yields the same artifact.
When the artifact changes, point the links at the commit that shipped it: a
commit cannot name itself, so the pin lands in the commit after the new
`antknl.sb3` (see [Reproducible builds](#reproducible-builds)). The link also
carries the boot flags as query parameters, so one URL configures the whole
boot.

### Boot flags

Flags are read from the URL query (Search Params extension) and override the
boot command line, so a link can flip any of them. A query value of `0`, `off`,
`no` or `false` means off; anything else means on.

| Flag | Values | Effect |
|---|---|---|
| `onscrkey` (also `osk`) | `0`/`1` | show the clickable on-screen keyboard |
| `font` | `1`-`3` in 0.5 steps | console text size (76x37 at 1, 50x27 at 1.5, 38x18 at 2, 25x12 at 3; the on-screen keyboard takes three rows) |
| `quiet` | `0`/`1` | suppress the echoed boot log |
| `morelog` (also `morelogging`) | `0`/`1` | extra boot lines: scheduler, theme, font, inodes |
| `loginattemptuser` (also `login`) | user name | pre-fill the login name; the vault password is still required |
| `theme` | `mint`, `indigo`, ..., `butter` | palette to boot with (writes `/etc/theme`) |
| `wrap` | `0`/`1` | `walk` starts with word wrap |
| `syntax` | `0`/`1` | `walk` starts with syntax colouring |
| `css` | `0`/`1` | page colours in `browse` (default on; `0` = theme only) |
| `topbar` (also `bar`) | `0`/`1` | show the top bar (default on) |
| `image` | `1`-`4` | image density: 1 = 4x4 pen cells per character, 4 (default) = 20x20, capped at the character pitch (9x9 at font 1.5) |
| `size` | `WxH` (200-4000) | custom stage size in pixels (default 480x360); columns and rows are recomputed, so pair it with `font` for a larger, more detailed console. `cfg size WxH` saves it in `/etc/antknl.conf`, so a reboot keeps it |
| `tui` | `0`/`1` | no pen console: every line goes through `console.log`, input through `ask` |
| `slowboot` | `0`/`1` | restore the old multi-second cinematic boot walkthrough (default `0`: the prompt comes up in under a second) |

The boot command line still works when there is no URL: `console=tty0
root=/dev/vda1 rw osk=1 font=2 quiet`. URL parameters win over it.

### Runtime settings: high quality pen and warp timer

The Stage carries the `// _twconfig_` comment TurboWarp reads on load. Besides
1200 fps, turbo and no misc limits it asks for high quality pen (`hq`) and the
warp timer (`warpTimer`). At boot the kernel also sets turbo, 1200 fps, high
quality pen and unlimited misc limits through the **Runtime Options**
extension, so a bare URL cannot leave the console on the wrong renderer.

- [High Quality Pen](https://docs.turbowarp.org/high-quality-pen) renders the
  pen at the stage's real resolution instead of 480x360. That is what makes a
  high-density image cell worth drawing: at 480x360 the picture is scaled back down.
- [Custom Stage Size](https://docs.turbowarp.org/custom-stage-size) is
  requested at boot from `size=WxH` (URL, command line or `cfg size`) through
  the Runtime Options extension. `@layout` measures the top bar, status line
  and console from the stage edges, so the chrome stays on the rim; `480x360`
  remains the default, and `font=3&size=960x720` gives a 52x27 console with
  twice the glyph detail of the default font. The request is read back from
  the extension: if the runtime keeps the old dimensions, or the text is not a
  usable `WxH`, the console stays laid out for the stage that really exists and
  boot prints a `stage:` warning line (also in `dmesg`).
- [Warp Timer](https://docs.turbowarp.org/warp-timer) pauses a runaway "run
  without screen refresh" loop instead of freezing the page. TurboWarp only
  enables it in the editor and its current `_twconfig_` parser ignores the
  `warpTimer` key, so `extensions/keylog.js` also sets the compiler option as
  it loads. Every script compiled after that (boot, shell, apps) runs with it.

Extensions are declared in `Stage/main.fractch` with `use`, and fractch writes
each URL into `extensionURLs` so the runtime fetches the upstream copy. Our own
extensions are embedded as data URLs, so they work offline with no hosting:

| Extension | URL |
|---|---|
| Search Params | `https://extensions.turbowarp.org/ZXMushroom63/searchApi.js` |
| Drives | `https://marketplace.sdisk.us/api/v1/@sandisk/drives/versions/0.1.0/download` |
| Assets | `https://marketplace.sdisk.us/api/v1/@sandisk/assets/versions/0.1.0/download` (load/replace sprites, costumes, sounds and projects from URLs) |
| Fetch | `https://marketplace.sdisk.us/api/v1/@sandisk/fetch/versions/0.1.0/download` (raw HTTP requests, headers, status and URL helpers; `services` probes the proxy with it) |
| Key History | `https://extensions.mistium.com/featured/KeyHistory.js` |
| Terminal (host shell) | `…/@sandisk/terminal/versions/0.2.0/download` |
| Advanced Timers | `…/@sandisk/advancedtimers/versions/0.1.1/download` |
| Iframe Plus | `https://extensions.mistium.com/featured/Iframe+.js` |
| Python | `https://extensions.mistium.com/featured/Python.js` |
| GitHub API | `https://extensions.mistium.com/featured/Github.js` |
| JS (`js` command) | EvalPlus at `https://extensions.mistium.com/featured/EvalPlus.js`: eval in the page, console capture and await; the embedded jsrun at `extensions/jsrun.js` is still there for page widgets |
| Input Manager | `https://extensions.mistium.com/files/InputManager.js` |
| Runtime Options | `https://extensions.turbowarp.org/runtime-options.js` |
| keylog (this project) | embedded data URL, `extensions/keylog.js` |
| net (this project) | embedded data URL, `extensions/net.js` |
| img2bmp (this project) | embedded data URL, `extensions/img2bmp.js`: any browser-decodable image (and SVG through canvg) to a BMP data URL |

`pen` is built into the runtime. Drives, Key History, Terminal, Runtime Options,
net and the other Mistium tools refuse to run sandboxed, so MistWarp asks once
per load, exactly like `keylog`.

**When MistWarp asks:** EvalPlus (the `js` command) needs **Run with full
access**. keylog, jsrun, net and img2bmp are embedded in the project, so their
prompt has a **Give it full access** checkbox; tick it (MistWarp remembers the
choice for the next prompts). A sandboxed copy of those extensions cannot touch
the page, so `js`, the terminal keyboard, fetch/image helpers and widgets stay
silent. The `js` command itself is on EvalPlus, so it works even if jsrun is
left sandboxed.

Not loaded on purpose: **Optimised Blocks**. Its `add blocks to function` takes
a block stack, and fractch text has no way to hand it one - I tested the
documented `ext.add(...) { ... }` C-block form, plus `SUBSTACK` and `BLOCKS`
labels, and every variant is rejected by the parser. Loading it would only add
a fetch and an approval prompt for something the kernel cannot call. The timer
half of the idea is used (see `time` and the boot measurement below).

The `.sb3` is a build artifact. The text is the source of truth.

```sh
fractch run .            # pack, open MistWarp, repack on save
fractch check .          # parse + lint every file
bash tools/check.sh      # fractch check + the list-parameter and packed-list regressions
bash tools/pack.sh            # build antknl.sb3 (embeds extensions/, then normalises)
```

## Sprites

| Sprite | Role |
|---|---|
| `Stage` | All shared state: font tables, VFS/proc/mem/console tables, globals |
| `Kernel` | Boot, VFS, process table, scheduler, memory, `/proc`, syscalls, shell |
| `Draw` | The only sprite with pen blocks: paints the console grid and cursor |
| `Terminal` | `tty0` input device: turns key events into `kbd_line`, hands finished lines to the kernel through `kbd_lines` |
| `Process` | One clone per task; one CPU quantum per scheduler tick |

The kernel is monolithic on purpose: the shell calls `fs_*`, `proc_*` and
`mem_*` directly, so a command never pays a broadcast round trip. Only the
console and the CPU workers are separate targets, and they communicate through
the shared tables in `Stage` (`tty_log` / `tty_cur` / `tty_dirty`, `proc_*`,
`kbd_lines`).

## Boot flow

```
when flag -> forever { boot(); broadcast shell_start; sched_loop(); }
```

`boot()` resets every subsystem in order: memory (256 x 4K frames, 32 reserved
for the kernel) -> VFS (initramfs unpacked into inodes) -> environment ->
`/proc` generators -> process table (`init`, `kthreadd`, `kworker/0`,
`rcu_sched`) -> login banner and motd. Boot no longer sleeps between phases:
each phase yields a single frame (`@boot_pause`, `wait 0`) so the draw loop can
paint, and the whole start reaches the prompt in well under a second.
`?slowboot=1` restores the old 1.3s cinematic pacing. `sched_loop()` then runs
at about 100Hz, one quantum per task per tick:

```
tick += 1; proc_sched(); broadcastWait sched_tick;
```

`broadcast and wait` gives every `Process` clone exactly one quantum per tick,
in clone order: that is the round-robin scheduler. Waking sleepers, logging
exits and freeing the dead process's frames happen in `proc_sched()`.

## Console

- 5x7 bitmap font (95 glyphs, ASCII 32-126, upper and lower case). The
  default `font_px = 1.5` draws 7.5x10.5 characters on a 9x12 cell, a 50 x 27
  grid (24 rows with the on-screen keyboard on). The font table is data in
  `Stage/main.fractch`.
- Text size is the stage variable `font_px`: `1` gives 5x7 characters on a 6x8
  cell (76 x 37 grid), `1.5` is the default (50 x 27, 24 with the keyboard), `2` gives 10x14 on a
  12x16 cell (38 x 18), `3` gives 15x21 on an 18x24 cell (25 x 12). Set it and click the green flag, or pass `font=N` on the
  boot command line: the kernel re-derives the pitch, `tty_cols`/`tty_rows` and
  the pen size. Only the status row is pinned (to the floor of the stage); the
  console and the on-screen keyboard grow upwards from it. The grids above
  assume the default 480x360; with `size=WxH` the columns are
  `floor((W/base - 4)/font_px)` (base 6, or 5 with `tight`) and the rows use the
  extra height, so `font=3&size=960x720` is a 52 x 27 console at full detail.
- The kernel splits the font into `font_rows` once at boot (glyph *i*, row *r*
  is `item(font_rows, (i-1)*7 + r)`), so drawing a glyph is one list lookup per
  row instead of a chain of string slices.
- Every glyph row is stroked as a solid run of pixels (dot to dot), so letters
  are continuous bars rather than separate pen dots.
- The kernel keeps `tty_log` (up to 400 completed rows) plus the live row
  `tty_cur`; `tty_scroll` chooses which window of that log is on screen.
- `tty_dirty` triggers a console repaint and a keystroke only changes the one
  live row, so typing costs a row, not a screen. `bar_dirty` no longer means a
  bar: it means "the status row has a note to show" and folds into
  `status_dirty`.
- There is no input bar. The line being edited **is** the live console row:
  the prompt is written into `tty_cur` and `@draw_all` appends `kbd_line` to it
  while `kb_want`/`live_pend` is set, then draws a one-pixel caret in the next
  cell. The status row sits at the floor of the stage and carries the
  directory and task count on the left-centre plus the note (`[3/17] url`, `^N`
  when scrolled back) on the right.
- The backdrop (`Stage/assets/bg.svg`) is a plain `#000000` rectangle and the
  status band eraser paints the same `t_bg`, so clearing rows and the status
  band is invisible. Every sprite carries a data-free `assets/blank.svg` costume - it
  is hidden and never drawn, it just gives the target a costume.
- Repaint is incremental. `@draw_all` keeps a shadow copy of the rows on screen
  in `tty_shown` and only erases and redraws rows whose text actually changed,
  so one line of shell output costs one row of strokes instead of nineteen.
  `tty_force` requests a full `@wipe` (boot, `clear`, `font_px` change). The
  scheduler paces itself instead of ticking once per frame - `wait 0.01` while
  processes are runnable, `wait 0.05` when the table is idle -   and the draw
  sprite asks Runtime Options for the stage size at start, so the wipe covers
  the whole page at any stage size. Full-screen apps (`walk`, `dbout`, `font`) clear the log with
  `@tty_clear_soft` instead of `@tty_clear`: no wipe is requested, so a
  keystroke repaints only the rows whose text changed - about 74% fewer glyph
  strokes on a 17-row editor frame and no band wipe at all. `Terminal` also
  skips its 74-block `key pressed?` sweep while `kb_want` is 0, so a running
  command costs no key polling per frame. `@draw_all` also leaves the status
  row alone unless its own dirty flag is set, so a line of output no longer
  repaints the chrome around it.
- The status row and the on-screen keyboard keep a **signature** of everything
  they are drawn from (text, note, scroll badge, colours, grid geometry and the
  app buttons) and repaint only when it changes. Typing with `osk=1` used to
  redraw all 39 keys plus the button row on every keystroke; now it redraws the
  live console row and nothing else. A full wipe clears both signatures.
- In dock mode the app windows and the dock are only repainted when their own
  state changed (`app_dirty`) or a repainted console row actually crosses a
  window rectangle (`@app_over_row`). Typing at the prompt therefore no longer
  redraws an entire browse or file window. Window z-order is walked over the
  fixed three app slots by rank, so raising windows can no longer make every
  later repaint slower.
- Blank cells draw no pixel unless a highlight, selection or underline covers
  them, so they skip the glyph path (`@top_cell` and two nested calls) entirely.
  Blank cells are also tested before the 95-entry glyph list is searched, and
  `[n]` link markers are only parsed when the character really is `[`.
- The prompt tail is cut with one `substr` after a single visible-length scan
  instead of one concat per character, and `@join_list`/`@db_ansi` build in
  64-line chunks, so a 4000-row `dbcopy` or walk save is no longer quadratic.

### String tests and the numeric `=`

Scratch's comparison operators try numbers first, so `"0" == " "` and
`"0" == ""` are both **true** (`0` on each side). Anything that used
`ch == " "` or `s == ""` therefore treated a zero as a space or as the empty
string: `trim` ate leading and trailing zeros, the tokenizer dropped a `0`
argument, `@draw_glyph` refused to draw a zero, and output loops stopped when
the remaining text was `"0"`. Every character/string test in the kernel now
uses `length(x) == 0` / `length(x) > 0` or `contains(" ", ch)`, which are real
string operations. Keep it that way in new code.

### Colours

Console text can carry `{0}`…`{7}` markers, drawn from the stage palette `t_pal`:
`0` ink, `1` dim, `2` red, `3` yellow, `4` blue, `5` cyan, `6` grey,
`7` background (the same colour as the page). Markers are **zero width** — `Draw` skips them while drawing and
`@tty_put` counts visible characters with `@vis_len`/`@take_vis` — so colour
never shifts text or changes where a line wraps.

```
root@antknl:/# ls -l /etc      <- user green, separators dim, command grey
sh: foo: command not found     <- red
Ln 1, Col 12  F2 save  saved   <- dim frame, yellow value
```

The prompt, `sh:` errors, `/etc/motd`, `help` and the `walk` editor chrome all
use it already; anything printed with `@emitln("{2}text")` is red.

`ls` paints names by type — blue directories (`{4}`), cyan executables
(`{5}`, any `x` in the mode) and grey plain files (`{6}`) — and stays bare
inside a capture or pipe so scripts still parse its output.

### Text styles

The 5x7 face also has per-run styles, all zero-width like the colours:

| Marker | Effect |
|---|---|
| `{~}` … `{^}` | underline on / off (a one-pixel rule under the cell, pen thickness scaled with the font) |
| `{I}` … `{i}` | italic on / off (the glyph shears from the baseline, about two font pixels of lean) |
| `{B}` … `{b}` | bold on / off (a second stroke one pixel to the right of every run) |
| `{T}` … `{t}` | thin on / off (pen one pixel narrower, used for de-emphasised text) |
| `{U}` / `{L}` / `{u}` | uppercase / lowercase / as typed (`A` and `a` already have separate glyphs, so text is distinct without a marker) |

Markers nest with the colours and with each other, e.g.
`"{I}{B}title{b}{i}"`; each style is independent, so turning italic off leaves
bold on. `@is_mark` lists every marker, which is what keeps wrapping, column
counting and the copy/selection code from counting `{B}` as three cells.

`browse` uses them for its page titles (`{I}{B}`), `help` bolds the builtin
names and `man` bolds its section headings; any builtin can use them in its
output, e.g.
`echo "{I}Hello{i}"`. Inside a highlight or a text selection the glyph and
its underline are both drawn in the inverted colour, so the rule does not
disappear on a selected row.

`Ctrl+C` and `dbcopy` rebuild the text with **real ANSI**: `{0}`…`{7}` become
24-bit `38;2;r;g;b`, `{~}`/`{^}` become `4m`/`24m`, `{I}`/`{i}` become
`3m`/`23m`, `{B}`/`{T}` become `1m`/`2m` and `{b}`/`{t}` become `22m`, so a
paste looks like the screen (`@cut_vis` keeps every marker).

### Themes

Palettes are generated from the **SandUI** tokens: `makeTheme(seed)` keeps the
seed's hue and builds `primary` (h56 l82), `secondary` (h+18, l68), `deep`
(h36 l24) and `vivid` (h68 l54). Each terminal theme is eight slots —
**ink, dim, red, yellow, blue, cyan, grey, background**:

- ink = the seed's `primary` pastel, dim = the same hue darkened
- red/yellow/blue/cyan come from the SandUI `magenta`, `butter`, `sky` and
  `mint` tokens, so red always means error whatever the theme
- grey = `primary` of `charcoal`, background = `canvas` (`#000000`)
- the light themes (`petal`, `sky`, `butter`) invert it: dark ink, a pastel
  background (`hsl(h, 50%, 94%)`), and the accents darkened for contrast

`t_pal` slot 7 **is** the background: `@theme_apply` copies it into `t_bg`, so
`@wipe`, row erases and the status band all repaint in the theme colour and a light
theme covers the whole stage.

Thirteen ship in `theme_names`/`theme_flat`:

| Theme | Vibe |
|---|---|
| `mint` | soft green, the default |
| `indigo` | deep blue-violet |
| `mauve` | dusty pink-violet |
| `orchid` | warm orchid |
| `lilac` | pale lilac |
| `lavender` | cool lavender |
| `purple` | true purple |
| `grape` | muted violet-grey |
| `charcoal` | blue-grey, almost neutral |
| `magenta` | hot pink accent |
| `petal` | **light**: pink paper |
| `sky` | **light**: pale blue paper |
| `butter` | **light**: cream paper |

`/etc/theme` names the active palette and can override slots:

```
name=mint
pal0=#b7ebd1        # optional overrides, pal0..pal7 (pal7 = background)
```

Commands: `theme` lists everything with the active one marked, `theme <name>`
switches and writes `/etc/theme`, `theme set <0-7> <#rrggbb>` overrides one
slot, `theme reload` re-reads the files, and `theme new <name>` copies the
current palette to `/etc/themes/<name>`.

User themes live in `/etc/themes/`: one file per theme, eight `palN=#rrggbb`
lines, the file name is the theme name. They are scanned at boot, on
`theme reload` and after `theme new`, so editing
`walk /etc/themes/mine` and running `theme reload` makes `theme mine` work. A
file with fewer than eight valid colours is ignored.

Every switch forces a full repaint, so the whole console changes without a
reboot.

### walk, the text editor

`walk <file>` opens the file (creating it with `@fs_mkfile` if missing) and
takes over the console: dim header with the filename and a red `*` while
dirty, the buffer with the cursor shown as `_`, and a status row with
`Ln/Col` and the key hints.

| Key | Action |
|---|---|
| printable | insert at the cursor |
| `Enter` | split the line (type `:w`, `:q` or `:wq` on its own line to save/quit) |
| `Backspace` | delete before the cursor, or join with the line above |
| arrows | move the cursor; the view scrolls to keep it visible |
| `F3` | toggle wrap (also `:wrap` / `:nowrap`) |
| `F4` | toggle syntax colouring |
| `F2` | save through `@fs_write` |
| `Escape` | quit (warns `walk: changes not saved` if the buffer is dirty) |

Long lines never run off the screen: with wrap on (the default) `@walk_layout`
lays the buffer out into display rows and breaks each line after the last space
that still fits — hard-breaking a word longer than the row — while the footer
shows `w:on`. `F3`, `:wrap` or `:set wrap` (and the `:nowrap` forms) turn it
off; each line is then a single row on a horizontal viewport whose first column
`walk_left` follows the cursor, shown as `w:off`.

`walk` also colours `.fractch` and `.sh` files: comments dim, strings yellow,
keywords cyan and numbers blue, from the same `{n}` markers, so the buffer
itself stays plain text and the file is saved unchanged. `F4` toggles it.

Keys arrive through `kbd_osk`, then `kbd_dom`, then the debounced polling table
in `kbd_names`, so the editor works with a physical keyboard, the DOM path or
the on-screen keyboard.

Nothing types twice now. Three sources of doubling are closed: the keylog
extension only installs one keydown listener per page (`window.__antknlKeylog`),
so reloading the project cannot add a second one; `e.repeat` OS auto-repeat is
ignored; and when the DOM path takes over from the polling fallback, keys queued
while it was still unproven are dropped (`kbd_dom_prev`) instead of being typed
again.

### font, the font sheet

`font` prints the whole 5x7 face: a band of glyph codes, their seven rows drawn
as `#`/`.`, and a blank line, repeated until all 95 glyphs are shown. The band
width comes from `tty_cols`, so it adapts to `font=N` (6 per band at font 2,
12 at font 1, 4 at font 3). It shares the `dbout` pager — `PgUp`/`PgDn` or
arrows scroll, `c` copies to the clipboard, `q` exits — and is saved to
`/tmp/font.txt`.

### dbout, the debug report

`dbout` (also `dbgout`, `debugout`) builds one full-screen report of everything
the machine knows and shows it in a scrollable pager:

- build, release, command line and boot flags
- the settings `@cfg_load` actually applied: effective theme, font, css and
  topbar, each tagged `(file)`, `(url)` or `(default)`; the same line is logged
  to `dmesg`
- tty geometry, font size, stage size, status row
- active theme, the eight palette slots, theme count
- memory, ticks, shell state, walk state
- keyboard: extension present, DOM path status, key/char/token counts, queue
  depths and the boot `kbd_dbg` summary
- VFS node count, job count, mounts, environment
- `/proc/uptime`, `meminfo`, `loadavg`, `version`, `cpuinfo`
- the last 14 `dmesg` lines

The same text is written to `/tmp/dbout.txt`, and when the keylog extension is
loaded it is copied to the page clipboard immediately (the `keylog.putText`
block), so it can be pasted straight into a chat. In the pager: `PgUp`/`PgDn`
or arrows scroll, `c` copies again, `q` exits. Without the extension the file
is still written and the footer says where to get it.

### Reproducible builds

`tools/pack.sh` runs `fractch antknl.sb3 from .` and then `tools/sb3norm.py`,
which rewrites the archive with entries sorted by name and every timestamp
pinned to 1980-01-01 00:00 (zip stores DOS time, so an unnormalised build
changes bytes whenever it crosses a two-second boundary). Payload bytes are
copied untouched, and `fractch` reads the normalised archive as usual.
Identical sources now give an identical `antknl.sb3`, so a commit only shows a
new build when the project really changed.

Every build is stamped so a running console can be matched to one: `build_id`
in `Stage/main.fractch` (next to `kernel_version`) is printed as
`antknl 1.0.0 (build 2026-12-06) tty0` on the banner line just above the login
prompt. Bump it in the same commit as a new `antknl.sb3`; a second build on the
same day takes `-2`, `-3`. It is a plain constant rather than a timestamp, so
two packs of the same source stay byte-identical. The play links at the top pin
the artifact by commit sha for the same reason; after a build commit, repoint
them at it. The pre-commit hook runs
`tools/check.sh` first (parse/lint plus `tools/lint_lists.py`, which fails on a
list operation aimed at a custom-block parameter or a local - Scratch would
only ever fill a phantom list named after the parameter), then the same pack
script; either failure aborts the commit. `check.sh` also packs a throwaway
`antknl.sb3` and scans its `project.json`: any `LIST` field that names a list no
target declares fails the check, so the phantom-list class of bug cannot come
back through the compiler either.

### Top bar

A single bar sits in a band above the console (`t_top` down to the stage edge,
one text line plus padding, reserved by `@layout`). It belongs to whoever is in
front and is always the same shape:

```
[browse] example.com                         21:03:22  12 links   [x]
```

- **left**: the owning app in brackets — `antknl` at the prompt, the command
  name while a builtin runs, `browse`, `render`;
- **middle**: its subject — the prompt's `cwd`, the current URL, the first
  argument of the command;
- **right**: the clock (`HH:MM:SS` from the DOM, refreshed once a second) and
  live data: at the prompt the **battery** (`98%`, `98%+` while charging) plus
  runnable tasks and free memory; in browse the link count;
- **`[x]`**: a close box. In browse it leaves the browser, in `render` it
  closes the frame (the scheduler does it, because the frame has the keyboard),
  at the prompt it is ignored.

`topbar off` (or `?topbar=0`, or the close box at the prompt) hides it and gives
the console the row back; `topbar on` brings it back. The state is saved in
`cfg topbar`. Apps can move it with `@top_set(app, subject)` / `@top_shell()`;
`@top_extra_text()` decides the right-hand data for the current app.

### Status line and on-screen keyboard

The band between the console and the border is shared: normally it shows
`<cwd>  <n> tasks` centred in dim ink, refreshed by the scheduler only when it
changes. With `osk=1` on the boot command line it becomes a two-row, clickable
keyboard - letters on top, `1234567890/ <>` below, where `<` is Backspace and
`>` is Enter. Clicks are mapped through `mouseX`/`mouseY` and pushed onto
`kbd_osk`, which `Terminal` drains like any other key.

### Boot command line

`boot_cmdline` (a stage variable, default
`console=tty0 root=/dev/vda1 rw osk=1`) is parsed at boot by `@boot_parse`:

| Flag | Effect |
|---|---|
| `quiet` | dmesg lines are recorded but not echoed to the console |
| `osk=1` / `osk=0` | show the on-screen keyboard band, and reserve two rows for it |
| `font=1` … `font=3` | console text size in 0.5 steps, overriding the 1.5 default |
| `window=1` / `wm=1` / `bootflag` | launch the window manager on boot (graphical console only) |
| `gfx=1` | launch in graphics mode (implies window mode, larger stage) |
| `termenter` | `termenter` enters a host terminal (SSH-like); `window` opens/exits window mode |

Anything else is ignored, so kernel-style options like `root=` can stay in the
line for flavour. The parsed line is echoed as `Command line:` in dmesg.

### `tui`: running it without the console

`?tui=1` (or `tui` on the boot line) turns the pen console off and moves the
whole OS onto the two scratch primitives instead:

- **output**: every finished line is a real `console.log` (`keylog.consoleLog`),
  markers stripped. `Draw` still owns the pen but skips the grid, the status
  line and the top bar, so devtools is the only place output goes;
- **input**: the prompt is read with Scratch's `ask` and `answer()` — the ask
  bubble is the terminal — and `@ask` (passwords, vault login, `su`) does the
  same, so the logged-in session works without the keyboard queue;
- `browse` prints the page and returns, `dbout`/`font` print their whole report
  instead of paging, and `walk`/`pong` say they need the graphical console.

That makes the kernel testable in a player with no mouse, no pen and no
keyboard handling: open the browser console, boot with `?tui=1`, answer the
login prompt, and type commands into the ask box.

[tui mode in MistWarp fullscreen](https://editor.mistwarp.org/fullscreen?project_url=https://sandisk.rotur.page/antknl.sb3&fps=1200&turbo&limitless&tui=1&font=1.5&loginattemptuser=root)

### Keyboard

There is no ask box. `Terminal` edits `kbd_line` and hands a finished line to
the kernel through `kbd_lines`. It has two key sources:

- **DOM events** (preferred): the keylog extension queues real key names in the
  `kbd_dom` list and sets `kbd_dom_ok`; `Terminal` switches to this path and
  stops polling. This is what makes `Backspace`, `Enter` and the arrows work,
  since `key pressed?` cannot match those names.
- **Polling** (fallback): the 74-key table in `kbd_spec`, debounced, used until
  the extension has seen at least one key.
- **On-screen keyboard**: `kbd_osk`, filled by clicks on the keyboard band, is
  drained on every scan whichever of the other two paths is active.

`pong` reads all three queues directly, so it plays without a physical keyboard.

| Key | Action |
|---|---|
| `a`-`z`, `0`-`9`, space | type |
| `/ - . < > \| * ? = _ : ; ' ( ) [ ] { } @ # % & + , ! ^ $ ~` | type |
| `Enter`, right arrow | run the line |
| `Backspace`, left arrow | delete one character |
| up / down arrow | previous / next history entry |
| `PageUp` / `PageDown` | scroll the console back / forward 4 rows |

Scratch cannot distinguish shift, so input is lowercase. The **key names the
VM accepts are lowercase too**: the polling table must use `enter`,
`backspace`, `page up`, `page down` exactly, because the VM checks them with a
case-sensitive set and otherwise falls back to the argument's first character
(`"Enter"` becomes the letter `E`). The project also carries the TurboWarp settings comment on the
Stage (`// _twconfig_`, 1200 fps, turbo, HQ pen) - edit that comment, not the
block values, if you want to change the runtime settings; the boot also applies
them through Runtime Options, and `keylog` turns on the warp timer.

### Keyboard debugging

`extensions/keylog.js` is a small unsandboxed extension, embedded in the
packed project as a data URL (`use "keylog" from "extensions/keylog.js";`), so
nothing has to be hosted. It records the real DOM `keydown` events - what the
page received - and beside each one the same instant as the VM sees it:
`vmHeld` is Scratch's pressed-key list and `vmDown` is `getKeyIsDown()` for
that very key. Those two fields separate the two ways typing can fail:

- `vmHeld=[]`, `vmDown=false` for every key: the runtime never got the key
  (stage focus, or the key never reaching the VM).
- `vmHeld=["a"]`, `vmDown=true` and the terminal still does not type: the key
  arrived, so the bug is in `kbd_spec` or the scan loop, not the keyboard.

Press **Ctrl+Shift+D** while the project has focus: the log plus a snapshot
(`tty_cols`, `tty_rows`, `font_px`, `kb_want`, `kbd_line`, VM key state) is
copied to the clipboard and saved as `kbd-debug.log`. It is driven by the DOM
listener, so it still works when typing into the terminal does not. A copy is
also kept in `localStorage` under `fractch-keylog`. Other blocks: copy, save as
\[name], add line, clear, record keys, copy after every key; reporters for the
whole log, last key, last key code and key count.

MistWarp asks once per load before running an unsandboxed extension - that
prompt is expected.

## Filesystem

Every node is an inode row in parallel `Stage` lists (`fs_name`, `fs_parent`,
`fs_kind`, `fs_data`, `fs_mode`); the inode number is the row index. Deleting
marks a row `gone` instead of shifting indices, so paths and cwd never break.
`fs_resolve` handles `/`, `.`, `..`, `~`, relative paths and repeated slashes.

`/proc` entries are generated on read (`cpuinfo`, `meminfo`, `uptime`,
`version`, `loadavg`, `mounts`, `filesystems`, `cmdline`, `stat`,
`interrupts`, `vmstat`).

The accounting behind them is real, not cosmetic:

- `stat` reports `cpu user sys idle` ticks, `intr` (timer interrupts),
  `ctxt` (context switches, one per dispatched task), `processes` (tasks ever
  spawned) and `procs_running`.
- `interrupts` lists the timer and the i8042 keyboard counts.
- `loadavg` is an exponential average of the runnable count sampled once a
  second with 1, 5 and 15 minute constants, printed as `0.07 0.02 0.01
  1/5 <last pid>` — the same shape Linux uses.
- `vmstat` counts page allocations, frees and faults straight from the frame
  allocator (`pgfault`, `pgfree`, `pgalloc`, `nr_free_pages`).
- `meminfo` reports MemUsed, Slab (the 32 frames the kernel reserves at reset),
  PageTables/Shmem as 0, an antknl-specific `MemLargestFree` (longest free run,
  the fragmentation figure) and `PageFaults`.
- `ps` shows PID/PPID/state/nice/CPU/command; `top` adds a `cpu NN% busy`
  header, load, context switches and a per-process bar.
- Priority is real: negative nice (kernel threads) runs two quanta per tick,
  nice 0 runs one, positive nice runs every other tick.
- `/proc/uptime` second field is idle ticks / 100.

Ticks are split by kind: a task with negative nice (`kthreadd`, `kworker/0`,
`rcu_sched`) counts as system time, everything else as user time.

### The logo

The boot/login logo is plain ASCII text in `/etc/logo`, one line per row, at
most 19 characters wide and 10 rows tall (one screen). Only ASCII 32-126 is
drawable, since that is what the font covers. It is printed after login and by
the `logo` command. The built-in art is a hill:

```
    ____
   /    \
  /      \
 /        \
/
```

`@logo_default` holds it, so the default file and the upgrade path cannot
drift apart. A drive that still carries an older default (the letter A) has
exactly that content replaced once at boot; any other `/etc/logo` is the
user's own art and is left alone. In the source a literal backslash is doubled
and `\n` is a line break:

```fractch
@fs_add(etc, "logo", "file", @logo_default(), 644);
```

`neofetch` draws its own mascot next to the info column: a four-row side-on
ant, padded to a fixed width so every line lines up.

## Users, passwords and the encrypted drive

State lives on a **Drives** filesystem
(`https://marketplace.sdisk.us/api/v1/@sandisk/drives/versions/0.1.0/download`)
switched to `localstorage`, so files, users and vaults survive a reload.

- The first boot asks for a **new root password** (twice). It is the key for
  `/root`: `!/home/root` is locked `full` with PBKDF2-SHA256 (600k iterations)
  and AES-GCM, so only ciphertext is written to the drive. The password itself
  is never stored - not in `/etc/passwd`, not in `/etc/shadow` (there is no
  shadow file; the lock keeps a salt and a verifier instead).
- Every later boot asks for it again. Until it is entered the vault reads as
  "path not found": root's files are not chmod-ed away, they are encrypted.
- `su [user]` switches user and unlocks that user's vault.
- `adduser NAME` prompts for a password, appends the account to `/etc/passwd`
  and locks `!/home/NAME` the same way.
- `rmuser NAME` deletes the account, the home tree and the drive vault.
- `passwd` re-locks the current user's vault with a new password (needs the
  current one; the extension re-derives the key first).

Persistence has two layers. The Drives extension only *pretends* to support
storage modes - `setStorageMode` just records a string, there is no
localStorage/IndexedDB code in it - so the kernel parks `drives.exportDrives()`
in **browser localStorage** under `antknl:antknl.drives` after every change, and
`importDrives` restores it at boot. That is what makes the same drive, users and
vaults come back on the next visit, in the same browser profile.

On top of that the drive itself holds `!/antknl/vfs`, the shared tree (`/proc`,
`/dev` and `/tmp` are excluded because they are rebuilt at every boot), and one
`!/home/<user>/home.txt` per user. After every command the kernel serialises
and writes whichever of them changed, so `echo hi > /etc/motd` survives a
reload. Vault writes only happen while that vault is unlocked, so the plaintext
never leaves the encrypted file.

Passwords are typed on the prompt row, masked with `*`.

`keys` prints Key History's view of the keyboard - last key, keys currently
down, history length and the recent-key JSON - which is the fastest way to see
whether a physical key reached the page at all.

## Host shell, Python, JS and the web

Each tool is a command over the same filesystem:

| Command | What runs |
|---|---|
| `term CMD...` | a real shell command on **your** machine, through the Terminal extension's local bridge (`http://127.0.0.1:3050` by default). Prints stdout, then the exit code and stderr on failure. When the bridge is down it says so and prints nothing else. |
| `services` | probes the framed-page proxy (`127.0.0.1:8787`) and the terminal bridge (`127.0.0.1:3050`) and prints `up`/`down` with the URL or commands to use next. |
| `termenter` | a two-pane window manager: a real host shell on top, browse or Claw below. F2 terminal, F3 browse, F4 Claw, F7 split, F8 quit. |
| `d browse [--render] [URL]` / `d rotur` / `d files` / `d term` | open one of the detached GUI apps in its own desktop window and return to the prompt. `--render` keeps the real page in the browse window's iframe; without it the window shows the readable text. The window-mode dock buttons do the same; the browse and rotur windows survive after the command exits. |
| `python FILE.py` | the file's source is executed in the embedded Python (Pyodide). Its stdout is captured into `__antknl_out` and printed, so plain `print()` works; the first call pays the Pyodide download. |
| `js EXPRESSION` | EvalPlus `reporterBlock`: evaluates in the page, prints everything the code logged (or its value), and awaits async code. Accept MistWarp's **Run with full access** prompt for EvalPlus. Everything after `js ` is passed through exactly as typed (quotes, `=>`, `<`), so top-level `await`, `(async()=>{...})()`, and multi-statement snippets all work. To inject a `<script>`, set the tag's text before appending it; `innerHTML` scripts do not run. After load, `document.write` appends its HTML (scripts run, stylesheets apply) instead of replacing the editor page. |
| `git get USER REPO PATH [BRANCH]` | reads one file through the GitHub API, e.g. `git get mc20000-01 ant README.md`. Branch defaults to `main`. |
| `browse URL` | in a text console, a text-mode web page: `net` fetches it, runs its CSS and JavaScript in an offscreen sandboxed frame, then prints the rendered title, text, inline links and image previews. A site that blocks CORS is handed to the render frame automatically. In window mode the same command opens the dock browser instead. |
| `render URL` / `render off` | the same URL in a **real** iframe (Iframe Plus) sized to the console grid, for sites that block CORS or need to be seen rather than read. In window mode, `browse --render URL` keeps that frame inside the browse window instead. |
| `inputs` | Input Manager's DOM input state: all inputs, current id, cursor position and line. |
| `time CMD` | runs the command and prints `real N ms` from Advanced Timers (µs resolution available). Nested `time` is refused. |

The embedded jsrun extension (load it with **Give it full access**) also puts
controls on the page and binds a snippet to each:
`add button [TEXT] with id [ID] that runs [CODE]` and `add textbox
[PLACEHOLDER] with id [ID] aligned [ALIGN] that runs [CODE] on Enter` share a
small bar (bottom-left by default; `align widgets left|center|right` moves it
and aligns the textbox text). The bound code sees the textbox text as `value`
(`''` for a button), plus `event` and `key`. `when key [KEY] is pressed run
[CODE]` binds a snippet to a key (ignored while typing in any field), and
`clear widgets and key bindings` removes the bar and those keys.

Dynamic content is first-class: `add script [CODE] with id [ID]` runs once per
id and code, `add script from [SRC] with id [ID] and wait` waits for the file
(so a loader that appends its own `<script>`/`<link>` is finished before the
next block), and `add style ... once` / `add stylesheet ... and wait` keep one
tag per id, so calling them on every tick cannot pile up CSS. `remove tag`
takes any of them away again. `innerHTML`-inserted scripts still do not run;
append a real element (as the blocks do) instead.

Timers are also used at boot: with `morelog=1` the log ends with
`boot: N ms to the prompt`, measured across the whole kernel start.

Keyboard polling was tightened from 50 ms to 20 ms in both input loops while
waiting for a line, so typing feels immediate without a busy loop.

## Keys, copy and interrupt

| Key | Action |
|---|---|
| **drag the mouse** over the console | selects text; the selection is drawn inverted (ink block, background-coloured letters) and follows the pointer across rows |
| **Ctrl+C** | copies the selection to the clipboard; with no selection it copies the whole visible screen. The copy is real ANSI: every `{n}` becomes a 24-bit `38;2;r;g;b` colour from the current theme, so it looks in your editor/terminal the way it looks on screen. The result is shown as `^C NL` in the status row, not as a new console line |
| **Ctrl+K** | interrupts: clears the pending line and sets the SIGINT flag. `sleep`, `walk` and the shell notice it; the shell prints `Interrupted` and drops the rest of the command |
| **Ctrl+V** | pastes the clipboard as typed text; a newline in the clipboard runs the command, so a pasted script executes line by line |
| PgUp / PgDn | scroll the console |
| ↑ / ↓ | command history |

Ctrl+C and Ctrl+K are real DOM key events, so they arrive through `keylog`
rather than the "key pressed?" blocks. The selection is cleared by any new
output, because the text it pointed at has scrolled.

The drag is polled by the **scheduler loop**, not the draw loop: the draw loop
only wakes on dirty frames, which is why a drag looked dead before. If it still
feels wrong, `sel` prints the raw numbers it is working from - mouse position,
the row/column those map to, the selection ends, and the grid geometry
(`t_x0`, `t_top`, `t_adv`, `t_line`) - which is enough to see whether the
mapping or the painting is at fault.

## Settings: `cfg`

Everything persistent lives in `/etc/antknl.conf`, and `cfg` is the one command
that edits it. `cfg` alone prints the current values; `cfg KEY VALUE` sets one,
applies it immediately and writes the file back to the drive.

| Key | Values | Effect |
|---|---|---|
| `theme` | any theme name | recolours the console live and repaints |
| `font` | 1 to 3 in **0.5 steps** | glyph scale: 1, 1.5 (default), 2, 2.5, 3. `?font=2` works too; smaller steps so the jump between sizes is not a cliff |
| `tight` | 0/1 | removes the inter-character gap (`adv 5px`, `line 7px`) and widens the grid: font 1 + tight 1 is **92x48** instead of 76x40 |
| `wrap` | 0/1 | default wrap state for `walk` |
| `syntax` | 0/1 | default syntax colouring for `walk` |
| `osk` | 0/1 | on-screen keyboard |
| `quiet` | 0/1 | suppress the boot log |
| `morelog` | 0/1 | extra boot lines, including the boot timing |
| `css` | 0/1 | page colours in `browse` (default **1**; `browse --mono` overrides for one session) |
| `topbar` | 0/1 | top bar on/off (same as `topbar on` / `topbar off`) |
| `image` | 1 to 4 | image density: 1 = 4x4 pen cells per character cell, 2 = 9x9, 3 = 15x15, 4 (default) = 20x20. The raster is capped at the character pitch (a cell cannot be finer than one stage pixel), so at font 1.5 the top three settings all resolve to 9x9. `?image=N` works too |
| `size` | `WxH` (200-4000) | stage size in pixels, applied live through Runtime Options and written as `size=WxH`. A request the extension cannot honour is refused with a `stage:` message and leaves both the stage and the file alone |

URL flags still win over the file (they are checked before each value is
applied), so a link carrying `?theme=mint` is not undone by a saved charcoal,
and `size=` on the URL or boot command line beats the saved stage size.

Saved settings are applied **after** `@disk_boot` (`@boot_conf`), because both
`/etc/antknl.conf` and `/etc/theme` live on the drive: `cfg_load` first, then
`theme_load`, so `theme <name>` and `theme set <n> <colour>` survive a reboot
even if they were never written to the conf. A saved `size` is applied inside
`cfg_load`, before `@cfg_restyle` rebuilds the layout, so the console comes up
on the restored stage with a grid that fits it. `cfg theme` now writes both files
so they agree. Nothing is rewritten at boot: a file that holds data this build
cannot parse (a still-locked vault, for example) is left untouched, and the
built-in defaults are only used when nothing was saved at all.

The layout itself now has one definition (`@layout`), used by boot and by `cfg`,
so changing the font cannot leave the bar, status row and grid disagreeing.

`dbcopy` builds the **whole** `dbout` report - build, boot flags, tty geometry,
theme and palette, memory, ticks, shell/walk/keyboard state, mounts, env,
`/proc/uptime`, `/proc/meminfo`, `/proc/loadavg`, `/proc/version`,
`/proc/cpuinfo`, the last 14 dmesg lines and the **full terminal transcript**
(every finished row, with `--- screen cleared ---` markers where the screen was
wiped) - then puts it on the clipboard **as ANSI** and in `/tmp/dbout.txt`
(plain), without opening the pager. The transcript is `term_hist`, capped at
4000 rows, and survives `clear`. `dbout` and `dbcopy` share the
same `@dbout_build`, so the text is identical either way.

Typing happens on the prompt row itself: the caret is a one-pixel vertical line
after the last character, and the prompt, the text and the caret all live in the
console grid. The on-screen
keyboard (`cfg osk 1`) reserves two rows in `@layout`, so its own two rows never
collide with the last console line at any font size.

## Rotur

`rotur` opens a full-screen hub for [Rotur](https://rotur.dev): the app list is
the link list, and each app is drawn in the console rather than opened in a
browser. Arrow keys move, Enter opens, `b` goes back, `q` quits. The home links
are:

| Link | What it shows |
|---|---|
| Documentation | every page bundled from `rotur.dev/docs` (102 pages in `rotur-docs/`) |
| Claw | the public `/v3/posts` feed, newest first; Enter opens one post |
| Sable | threads and messages over the Sable WebSocket (needs a token) |
| Notebook | folders, note files (needs a token) |
| Reminders | the account's reminders (needs a token) |
| Profile | any public user (`rotur profile NAME`) |
| Apps | the official app directory, with website and scopes |
| Native | MistWarp's built-in Rotur account, status, social, shop, files, keys and economy blocks |

The same pages are direct commands when you do not want the hub:

```bash
rotur                  # hub
rotur docs [QUERY]     # bundled docs, filtered by title or route
rotur doc api/posts.txt
rotur claw             # public feed
rotur post ID
rotur profile flufi
rotur apps
rotur native           # built-in MistWarp Rotur blocks
rotur sable [THREAD]   # thread list, or one thread
rotur send main Hello  # needs a token
rotur notebook [PATH]
rotur reminders
```

Sign in once and the token is kept in `/etc/rotur.conf` (and in the page's
`localStorage` for the WebSocket helpers):

```bash
rotur login TOKEN
rotur whoami
rotur logout
```

The kernel detects rows above the cursor with the same key reader as `walk`,
and Draw gives the list the same margin scrollbar as browse. A long page scrolls
with Up/Down or PgUp/PgDn.

### The pulled docs

`node tools/crawl_rotur_docs.js` renders every reachable `/docs` page in a real
browser, clicks **Expand all** so collapsed endpoint details are included, and
writes `rotur-docs/<route>.txt` plus `rotur-docs/index.json` and a README index.
`python3 tools/embed_rotur_docs.py` then serializes those pages into
`extensions/rotur-docs.js`, which is packed into the `.sb3` as `antdocs`.
The app reads that bundled corpus first, so every `rotur docs` page works with
no network; `extensions/rotur.js` only falls back to the pinned `DOCS_REV` copy
if the bundle is absent. After re-crawling, regenerate the bundle, rebuild, and
commit both files.

MistWarp already ships the Rotur family as built-in extensions with the ids
`rotur`, `roturEconomy`, `roturKeys`, `roturStatus`, `roturSocial`, `roturShop`
and `roturFiles`. The project loads them and the Native page uses their account,
status, social, shop, files, keys and economy reporters. Those blocks use the
MistWarp Rotur login: sign in to MistWarp, then reopen the page. The built-in
economy extension no longer exposes credits or transfers, so those entries stay
hidden.

The project's token-aware HTTP/WebSocket extension is called `antrotur`, not
`rotur`: a custom extension with the plain id would collide with the built-in
registration and lose its blocks. The token commands above keep using
`antrotur`; the Native page is the bridge to the built-ins.

## Text browser

`browse URL` from a text console opens a page **in the console**, not in a
frame (in window mode `browse` opens the dock browser instead, with its own URL
bar and optional framed page):

- the readable text is appended to the scrollback - nothing is cleared, so a
  page you left is still above you;
- up to 60 links are numbered **where they sit in the text** (`[1]` … `[60]`),
  so the prose and its links stay together; an image wrapped in a link shows
  its `alt` text, or the word `image`, and that text is the link;
- page images switch that line to **image mode**: the picture gets its own
  line, four text rows tall and as wide as its aspect ratio needs (capped to
  the console), so it stays in proportion at every font size (the first three
  per page), each with its alt text above or beside it; each character cell of
  that line holds up to a 20x20 block of pen cells (`cfg image 4`, the default),
  capped at the character pitch and lowered automatically when the source
  picture has fewer pixels than that, so the picture fills exactly its rows
  instead of overflowing them;
- following a link whose path ends in `.svg`, `.png`, `.jpg`, `.jpeg`, `.gif`,
  `.webp`, `.avif`, `.bmp` or `.ico` keeps its empty text page in history and
  opens the pen viewer on the picture automatically; GIFs decode like any other
  bitmap and show their first frame (the browser canvas has no animation here);
- a **scrollbar** lives in the right margin (unless `sys scrollbar off`): its
  thumb shows which slice of the page is on screen, and clicking or dragging
  it scrolls there directly. It replaces reaching for the arrow keys;
- **up/down or left/right** still move the link cursor (the status row shows
  `link 3/17 https://…`) and the view scrolls just enough to keep the
  highlighted line on screen; every marker `[n]` ends its own line, so no two
  links ever share a row,
- with the on-screen keyboard on, every link is also a `[n]` button on its own
  row (the `<` and `>` slots scroll through pages of links),
- **moving the mouse** over a link's line selects it — the pointer is free, it
  is not captured or hidden — and a **click** follows it,
- **Enter** or **Space** follows the selected link, a **digit** jumps to that
  link and opens it,
- **b** goes back through history, **r** reloads,
- **v** draws the current URL as an image with the pen (`img URL` from the
  shell does the same), any key returns,
- **PgUp/PgDn** move the cursor a whole screen of links at a time (on a page
  with no links they scroll the text),
- **q**, Ctrl+K or the top bar's **`[x]`** leaves the browser.

Text selection is switched off while browsing so the pointer is purely a link
cursor; it comes back the moment you leave.

All five parts of a page (title, text, links, colours, image URLs) come from
**one** fetch, and the payload is split on a `[[ANTKNL]]` marker, so following
links is a single request per page. The fetched HTML is first loaded into an
offscreen, sandboxed iframe (`allow-scripts` only) so its own CSS and
JavaScript run in document order; the rendered DOM is then walked for prose,
links and images. A page whose scripts never settle falls back to the static
HTML pass after a few seconds. A site that blocks CORS (or is simply
unreachable) **stays in text mode**: browse says so and leaves the page you
were reading in front. It never opens a frame on its own; `browse --render
URL` is the explicit way to show a page in the sandboxed frame.

- **Links are numbered inline**, and the line holding the selected link is
  drawn inverted; the pointer picks whichever numbered line it is over.
- **Page colours (on by default):** the rendered page's effective text and
  background colours are applied to the console for that page. Only a real
  background is trusted, so a browser-default black does not repaint the
  console on a dark theme; if no background is painted, the theme stays. The
  page header prints what was found (`css on  text #ffffff  bg #000000`).
  `browse --mono URL` (or `cfg css 0`, `?css=0`) keeps the theme; the theme is
  restored when you leave browse either way.
- **Pages that need JavaScript** run: inline and external scripts execute in
  order inside the offscreen sandboxed iframe, CSS is applied, and the text is
  read **after** the DOM settles, so `##.##` placeholders and template sites
  render their filled-in values. The iframe has no same-origin access and can
  only `postMessage` a snapshot back, so a page cannot reach the editor, open
  tabs or navigate the project. `browse --render URL` / `render URL` still show
  the actual page, sized to the console grid, when you want to look at it
  rather than read it.

### Local proxy for framed pages

Sites that send `X-Frame-Options` or a CSP frame rule stay blank in `render`.
`tools/proxy.js` is a dependency-free Node proxy for those pages:

```bash
node tools/proxy.js --port 8787
# then in the shell
render http://127.0.0.1:8787/https://example.com/
```

Every proxied response carries `Access-Control-Allow-Origin: *`, and
`X-Frame-Options`, `Content-Security-Policy` and `Set-Cookie` are dropped. On
the way out, `href`, `src`, `srcset`, form `action`, CSS `url()` and `@import`
are rewritten to absolute URLs back through the proxy, so relative links and
images keep working. The server binds to `127.0.0.1` by default and refuses
loopback, RFC 1918, link-local, CGNAT and IPv6 local targets; pass
`--allow-private` only when you are proxying something on your own machine
(`--host 0.0.0.0` plus `--allow-private` exposes your LAN, so do not do that).
`--max-mb` (default 10) caps a response and `--timeout` (20 s) caps a fetch.
`http://127.0.0.1:8787/img?u=<encoded-url>` is a short alias for the same
lookup, handy as the URL argument of `img2bmp` or `img`.

### Local terminal bridge

`term` does not run anything inside the project: it posts the command line to
the Terminal extension's local bridge, which runs it in a shell on this machine
and returns the result. The bridge listens on loopback port 3050 by default.
The kernel talks to it with `net.js` and the page's own `fetch`, because the
Terminal extension's fetch helper refuses a loopback URL even when the bridge is
up (that is why the pinned `6c35c06` build reports "bridge offline"):

```bash
# start the bridge that ships with the Terminal extension
python3 ~/Projects/exts/TerminalBridge/server.py

curl -s http://127.0.0.1:3050/health
# {"alive":true,"ok":true,"os":"linux",...}

curl -s -X POST http://127.0.0.1:3050/run \
  -H 'Content-Type: application/json' \
  -d '{"command":"uname -a"}'
# {"returncode":0,"stdout":"Linux ...","stderr":"","truncated":false}
```

From the shell:

```bash
term uname -a
term ls -la ~
```

`term` prints stdout, then reports a non-zero exit with stderr. Both services
bind `127.0.0.1`, so only this machine can reach them; the bridge runs commands
as your user, so keep it on loopback. `services` checks the bridge and the
framed-page proxy in one shot and prints the URLs to use.

## termenter window manager

`termenter` (also `wm`) opens a small tiling window manager on the console
grid. The upper pane is a real host shell through the terminal bridge; the
lower pane is `browse` or the Rotur **Claw** feed. The host shell keeps its own
working directory, so `cd /tmp` followed by `pwd` reports `/tmp` without
restarting the session.

Keys: **F2** focuses the terminal, **F3** opens browse, **F4** opens Claw,
**F7** maximises or restores the split, **F8** returns to `frsh`, and **Tab**
switches panes. In the terminal, arrows recall history and PgUp/PgDn scroll.
In browse, `u` starts a new URL, `r` reloads and arrows scroll. In Claw, Enter
opens the selected post, `b` goes back, `r` reloads and arrows move.

The window manager and the rest of the console keep text case: Scratch's font
lookup used to be case-insensitive and always drew the uppercase glyph, and
style markers such as `{u}` matched `{U}`. The pen now indexes glyphs by ASCII
code and compares style markers by code, so commands and page text read back
exactly as typed.

The browser reserves many Ctrl shortcuts (Ctrl+R reloads the page, Ctrl+Q
quits the browser), so the window manager uses function keys instead. Browse
retries a blocked fetch through the local proxy; start the proxy and the
terminal bridge first if either pane reports that it is offline.

## Window mode, dock and detached apps

`window` turns the console into a graphical desktop: the terminal becomes a
real frame above a launcher dock with **term**, **browse**, **rotur** and
**files** buttons. Every button has its icon and label inside the button, and
the terminal frame plus every app window is clamped above the dock. Windows can
be dragged by their title bars, resized from the bottom-right grip, minimized
to a title strip (the same button restores them) and closed. The title bar of
each app shows its name, with `_` and `x` controls.

`d browse [--render] [URL]`, `d rotur`, `d files` and `d term` open the same
apps from the shell and return immediately, so the prompt stays usable. Clicks
in the app windows are queued to the shell's input loop: browse link rows
follow a page, rotur rows activate a page or action, and the file manager
descends into directories and opens a text viewer. The terminal keeps its
window frame; the console rewraps its stored scrollback when the window width
changes instead of letting old lines run past the right edge.

**The browse window is a real browser.** Its toolbar has back, forward, reload
and home buttons plus a URL bar; clicking the bar places the caret where you
clicked, typing edits there, Left/Right/Home/End move the caret,
Backspace/Delete edit around it, Enter navigates and Escape leaves the field.
Typing repaints only the address bar, not the whole desktop. While browse is the
front window, Ctrl+L (or Ctrl+Shift+L) or Alt+D focuses the URL bar with the
whole URL selected, Ctrl+R reloads, and Alt+Left/Right (or Ctrl+[ / Ctrl+]) go
back and forward. The **R** button toggles render mode. In render mode the sandboxed
page iframe stays over the window's content area instead of the whole stage:
it is repositioned while the window is dragged or resized, hidden when the
window is minimized, covered by another app or closed, and shown again when
the browse window comes back to the front. `browse --render URL` and
`d browse --render URL` open straight into that mode. With render mode off,
the window shows the readable page text with numbered links and scroll buttons;
the links inside a framed page navigate inside that iframe.

## Image viewer

`img URL` (also `image`, `view`) draws an image with the **pen**, full screen:
`net.js` fetches the URL, rasterises it on a canvas at up to four pen cells per
character cell (four times the detail of the old 2x2 tile, and no upscaling of a
small source) and returns one `#rrggbb` per cell; the draw sprite merges runs
and paints each row with the pen. Smoothing is high, so downscaled photos keep
their shape instead of picking up nearest-neighbour blocks. SVG is the intended
format (vector marks survive the low resolution), but any image the browser
decodes works (PNG, JPEG, GIF, WebP); transparent areas sit on black. Any key
returns to the console. `v` in browse runs the same viewer on the page URL, and
following an image-file link opens it automatically.

The top bar shows the site's **favicon** (`/favicon.ico`, one text row tall at
eight pen cells per character) between the clock and the close box, and clears
it when browse exits.

**Images are a terminal feature, not a browse one.** Any output line can carry
the marker `[[IMG:url]]` (or `[[IMG:url|alt]]`), and the terminal switches that
line to **image mode**: the picture gets its own four text rows and a width
from its own aspect ratio, so it stays in proportion at every font size. Each
character cell holds up to 20x20 pen cells at the default `cfg image 4` and
`cfg image 1..3` lowers that to 4x4, 9x9 or 15x15, but the raster is capped at
the character pitch (`t_adv`): a cell can never be finer than one stage pixel,
so at font 1.5 the top three settings resolve to 9x9. That cap is also what
keeps the picture inside the four rows it reserves - before it, a step above
the pitch was drawn at 1px per raster cell and overflowed its line. The kernel
also lowers the step per picture when the source has fewer pixels than the
requested raster, so a small icon is never upscaled and a big one gets the full
grid. Draw paints the slice belonging to each repainted row, so the picture
scrolls with the text and stays sharp at any font size. GIFs work in an image
line (same browser decode as the viewer, first frame), as do PNG, JPEG, WebP,
AVIF, BMP and ICO. `browse`
translates its page image numbers into that marker, so shell output, `walk` and
programs get the same thing - for example `img --line URL`, or
`echo '[[IMG:https://example.com/logo.svg]]'`. An image line that cannot be
fetched prints `[image unavailable]` instead.

With the on-screen keyboard on, browse puts every page link on its button row
as `[n]` (seven columns per button, `<`/`>` scroll through pages), and apps can
add their own with `button LABEL [TOKEN]`; the token is what the press sends.

### img2bmp

The `img2bmp` extension turns any format the browser decodes (PNG, JPEG, GIF,
WebP, AVIF, BMP, ICO) plus SVG (with a canvg fallback) into a
`data:image/bmp;base64,...` string. The `ALPHA` menu chooses **opaque**
(32-bit BGRA on black) or **keep alpha** (also 32-bit, with a BITMAPV4 header
and an alpha mask so transparent pixels stay transparent when decoded).
`WIDTH` and `HEIGHT` are **maxima**: the picture is scaled down to fit inside
them, keeps its aspect ratio, is never upscaled, and `0` means 512. The terminal's rasteriser uses the same canvg +
32-bit BMP path when a browser refuses an SVG, so the picture still shows up.

Animated GIFs are supported too. `BMP strip of URL ... with frame timings`
loads gifuct-js on demand, composites every frame with its GIF disposal rule,
scales each frame, and stacks them into one tall BMP. It returns JSON with the
image and everything a player needs to slice and time it:

```json
{"bmp":"data:image/bmp;base64,...","width":512,"height":2048,
 "frameWidth":512,"frameHeight":256,"frames":8,"dropped":0,
 "delays":[100,100,80,120,100,100,80,120],"alpha":false}
```

`delays` are milliseconds per frame. A still image comes back as a one-frame
strip. The strip is capped at 256 frames, 8192 rows and about 4 megapixels;
`dropped` says how many frames did not fit. `BMP of URL` stays the first-frame
converter.

## Shell

`sh_run` tokenizes with quote support, splits pipelines on `|`, and handles
`>` / `>>` / `<`. Captured stages run through `sh_out` and `sh_pipe`, so
`cat /proc/meminfo | grep Mem` works. Unknown commands fall back to
`/bin/<name>` shell scripts, which the shell interprets line by line.

| Group | Commands |
|---|---|
| files | `ls` `cd` `pwd` `cat` `touch` `mkdir` `rmdir` `rm` `cp` `mv` `chmod` `stat` `find` `df` `mount` |
| processes | `ps` `top` `kill` `fork` `wait` `sleep` |
| text | `echo` `grep` `wc` `head` `tail` `sort` |
| system | `free` `uname` `hostname` `whoami` `id` `date` `uptime` `dmesg` `env` `export` `trace` |
| session | `help` `man` `logo` `clear` `history` `kbdlog` `exit` `sh` `neofetch` `panic` `reboot` `shutdown` |
| demos | `pong` (w/s or arrows, `q` quits) `banner <text>` (double-size block letters from `font_rows`) `clock` (the time in block digits) |
| editor | `walk [file]` (also `edit`, `vi`, `nano`): full-screen text editor over the VFS |
| inspect | `dbout` (also `dbgout`, `debugout`): full-screen debug report, copied to the clipboard `font` (also `fontlist`, `glyphs`): the whole 5x7 font as a sheet `img URL` (also `image`, `view`): draw an SVG/PNG/JPEG with the pen, full screen; `img --line URL`: put it inline as an image line `button LABEL [TOKEN]` (also `button clear`): add a button to the on-screen keyboard row |

Things worth trying:

```sh
uname -a
ls -l /
cat /proc/meminfo
dmesg | tail
fork 3 then ps / top
kill -9 <pid>
echo "log line" > /tmp/notes
cat /etc/motd | grep linux
sh /bin/sysinfo
trace        # syscall tracing on; every read/write/fork/kill is logged
panic "init died"
```

### System UI: `sys`

The scrollbar is a system feature, not part of browse: `sys scrollbar off`
hides the track in the right margin (and browse stops treating that margin as a
drag target), `sys scrollbar on` brings it back. The setting is saved in
`/etc/antknl.conf` as `scrollbar=0|1`, so it survives a reboot; apps that draw a
list may hide it for their own screen without changing the saved value. The
thumb is drawn flipped: position 0 (the newest line, or the first row of an app
list) is at the **bottom** of the track, and scrolling back in time moves it up.

## Limits

- Processes are simulated tasks: a clone spends a quantum decrementing its
  work counter. There is no real instruction interpreter, so `fork` produces
  CPU load rather than new programs.
- Cooperative scheduling: clones are fair per tick, but a command that blocks
  (`sleep`, a pending `ask`) blocks the shell, not the kernel.
- No user/kernel isolation, permissions are advisory (`chmod`, `ls -l`, uid 0).
- The console defaults to 480x360; `size=WxH` can enlarge it, but long boot
  lines still wrap. `reboot` and `shutdown` restart the boot script, which
  resets every table.
# ant
