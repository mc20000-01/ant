# Draw (`Draw/main.fractch`)

Draw is the **only** sprite that owns pen blocks. It keeps four colours
(`t_ink`, `t_pen`, `t_dim`, `t_bg`) and renders from Stage state. Geometry is
derived from `t_px` (see Stage/Architecture).

## Forever loop responsibilities

```
mouse tracking (gfx_pixel/gfx_full)
img_want → @img_paint
tty_dirty (text)        → @draw_all
tty_dirty (gfx wm)      → @draw_gfx_wm
tty_dirty (gfx console) → @draw_all + @draw_gfx_console_chrome
bar_dirty              → @draw_status (input bar only)
top_dirty              → @draw_top
status_dirty           → @draw_status
web_on                 → @web_sb_drag, @web_hover
top_on                 → @top_click
gfx_dirty              → @gfx_exec
osk                    → @osk_click
```

## Blocks

### Framebuffer / wipe
| Block | Purpose |
|---|---|
| `@img_paint()` | paint the full-screen image cell grid |
| `@pv_row(p_pv, p_slice, p_r)` | paint one preview row |
| `@wipe()` | penClear to background, reset signatures |
| `@page_colors()` | apply browse page colours |

### Gfx
| Block | Purpose |
|---|---|
| `@gfx_exec()` | run the queued `gfx_op` |
| `@gfx_text_at(p_x,p_y,p_text,p_color)` | glyph text at a point |
| `@gfx_rect(p_x1,p_y1,p_x2,p_y2,p_color)` | filled rectangle |
| `@draw_gfx_wm()` | desktop + terminal window chrome/text |
| `@draw_gfx_console_chrome()` | console window border/title/controls + bottom bar |

### Main console
| Block | Purpose |
|---|---|
| `@draw_all()` | full repaint: backdrop, rows, input line, status |
| `@d_vis(p_s)` | visible text (strip markers) |
| `@d_tail_n(p_s,p_n,p_total)` / `@d_tail(p_s,p_n)` | tail/clip helpers |
| `@d_char(p_s,p_v)` | glyph cell draw |
| `@draw_caret(p_r,p_c,p_ch)` | caret |
| `@erase_row(p_r)` / `@erase_at(p_y)` | clear a row/pixel line |
| `@draw_text_row(p_text,p_r)` | one text row |
| `@draw_status()` | input bar and/or status row |
| `@osk_buttons()` / `@draw_osk()` / `@osk_click()` | on-screen keyboard |
| `@ul_cell(...)` | underline cell |
| `@draw_glyph(p_ch,p_col,p_y,p_clr)` | 5x7 glyph |
| `@draw_glyph2(...)` / `@draw_idx(p_i,...)` | styled glyph |
| `@draw_top()` / `@top_icon()` / `@top_band()` / `@top_str()` / `@top_box()` / `@top_click()` | top bar |

### Web / scrollbar / selection
| Block | Purpose |
|---|---|
| `@web_hover()` / `@web_sb_drag()` | link hover + scrollbar drag |
| `@draw_scrollbar()` | scrollbar |
| `@sel_hit()` / `@sel_row()` / `@sel_col()` / `@sel_start()` / `@sel_move()` / `@sel_cmin()` / `@sel_cmax()` / `@fill_sel()` | text selection |

### Utility
`@idx`, `@substr` (local copies, same as Kernel's).

## Styling rules

Text may carry `{n}` markers (0 ink, 1 dim, 2 red, 3 yellow, 4 blue, 5 cyan,
6 grey, 7 black/background). `@mark_run` collapses runs; `@d_vis` returns the
printable text. `cfg syntax` adds keyword highlighting for shell input.

## Gfx window layout

`@draw_gfx_wm` draws:
- desktop backdrop `#0b1220` and a 48px vertical grid
- shadow, window background `#141a2a`
- 2px border `#3a5fa8`
- title bar `#1f3b73` with `terminal`, `_`, `x`
- resize grip bottom-right
- `wm_term` lines and the `cwd $ input` line

`@draw_gfx_console_chrome` draws the same chrome around the normal console and
a bottom bar with pinned apps `[Term] [Browse] [Rotur] [Files]`.
