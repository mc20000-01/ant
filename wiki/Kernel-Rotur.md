# Rotur app blocks

The Rotur app is a full-screen pager (like browse) with parallel row lists so
headers can sit between links without breaking selection.

## State

- `rotur_on`, `rotur_page`, `rotur_page_arg`, `rotur_title`
- `rotur_sel`, `rotur_top`, `rotur_b_top`
- `rotur_rows` (display text), `rotur_akind` (row kind), `rotur_aarg` (arg)
- `rotur_body` (detail body), `rotur_back` (back stack), `rotur_note`
- `rotur_tok` (saved token), `rotur_user`

## Blocks

| Block | Purpose |
|---|---|
| `@rotur_conf_read()` / `@rotur_conf_save()` | read/write `/etc/rotur.conf` (token) |
| `@rotur_addrow(p_text, p_kind, p_arg)` | append a row with kind/arg |
| `@rotur_snip(p_text)` | truncate text for a row |
| `@rotur_addbody(p_text)` / `@rotur_bodytext(p_text)` | detail body helpers |
| `@rotur_fail(p_msg)` | show an error page |
| `@rotur_reset(p_title)` | clear rows, set title |
| `@rotur_select_first()` | select the first link |
| `@rotur_build(p_page, p_arg)` | build a page: `home`, `feed`, `profile`, `docs`, `claw`, `notebook`, `reminders`, `native`, `originchats` |
| `@rotur_win()` | draw the app window |
| `@rotur_draw()` | paint rows/body |
| `@rotur_move(p_d)` | move selection |
| `@rotur_activate()` | open the selected row |
| `@rotur_backpage()` | pop the back stack |
| `@rotur_key(p_k)` | key handler |
| `@rotur_loop()` | app loop |
| `@rotur_start(p_page, p_arg)` | entry |

## Commands

- `cmd_rotur` — hub / subcommands: `login`, `logout`, `whoami`, `feed`, `post`,
  `profile`, `docs`, `claw`, `notebook`, `reminders`, `native`, `originchats`
- `cmd_rotur_oc(p_sub)` — OriginChats client
- `cmd_rotur_call(p_sub)` — Rotur Voice client

## Built-in native extensions

The hub exposes the MistWarp built-ins directly: `rotur`, `roturEconomy`,
`roturKeys`, `roturStatus`, `roturSocial`, `roturShop`, `roturFiles`. Calls are
guarded by `rotur.loggedIn()` so a logged-out user does not get a login popup.

## Custom extension (`antrotur`, `extensions/rotur.js`)

Adds docs, Sable, notebook, reminders and token auth. `net.get` fetches live
docs, with `rotur-docs.js` (`antdocs`) as the offline bundle. `DOCS_REV` pins
the remote docs snapshot.
