# Terminal (`Terminal/main.fractch`)

The keyboard driver. No ask box, no pen. Every 0.02s it scans the key tables
and debounces each key so one press is one event. Typing edits `kbd_line`
(shown by Draw in the input bar); Enter hands the finished line to the kernel
through `kbd_lines`.

## Blocks

| Block | Purpose |
|---|---|
| `@kbd_scan()` | main poll: OSK, DOM path or `sensing.keypressed` fallback |
| `@kbd_osk_scan()` | drain `kbd_osk` tokens queued by Draw |
| `@kbd_dom_scan()` | drain `kbd_dom` (raw DOM key names from keylog) |
| `@kbd_dom_key(p_k)` | handle one DOM key (`^C`, `^K`, PageUp/Down, Enter, arrows, Backspace, chars) and `BR*` browser shortcut markers |
| `@ab_key(p_k)` / `@ab_edit_fix()` / `@ab_focus_url()` | caret-aware URL bar editing, view clamping and shortcut focus |
| `@kbd_type(p_ch)` | insert a character into `kbd_line` |
| `@kbd_back()` | backspace |
| `@kbd_enter()` | commit the line: push to `kbd_lines`, clear `kbd_line` |
| `@kbd_hist(p_dir)` | walk `hist` |
| `@kbd_scroll(p_d)` | move `tty_scroll` |
| `@substr(p_s, p_a, p_b)` | local substring helper |

## Input priority

1. `walk_on` → editor owns the queues (return).
2. OSK tokens (`kbd_osk`).
3. DOM path (`kbd_dom_ok`) — covers Backspace/Enter/arrows.
4. `sensing.keypressed` fallback over `kbd_names`/`kbd_tokens`/`kbd_chars`
   built from `kbd_spec` at boot.
5. `kb_want == 0` → skip (a command is running).

## Special keys
- `^C` (Ctrl+C) → `clip_want=1` (copy selection)
- `^K` (Ctrl+K) → `sig_int=1`, clears the line (interrupt)
- PageUp/PageDown → scrollback

## `kbd_spec`

A tab-separated table `name \t char \t token` for letters, digits, punctuation,
and special keys (`enter`, `backspace`, arrows, page up/down). `@kbd_reset`
builds `kbd_names`, `kbd_chars`, `kbd_tokens`, `kbd_held` from it.
