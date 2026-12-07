# Kernel system blocks (part 2)

## Boot & layout

### `@boot_parse()`
Reads the boot cmdline (`boot_cmdline`) and URL flags (`@url_flag`) and sets
`boot_*` / `cfg_*` variables: `quiet`, `osk`, `font`, `theme`, `tui`,
`window`/`wm`/`termenter`, `gfx`, `size`, `wrap`, `syntax`, `css`, `topbar`,
`morelog`, `loginattemptuser`.

### `@boot_size(p_s)` / `@size_q()`
Parse `size=WxH`. In window mode with no explicit size, capture the screen
resolution (keylog `screenSize`) and double it when either side ≤ 1000.

### `@layout()`
Derives the text grid from `stage_w`, `stage_h`, `font_px` and `cfg_tight`
(see [Architecture](Architecture.md)). Gfx mode offsets by `win_x/win_y`.

### `@url_flag(p_name)` / `@flag_on(p_v)`
Read a flag from the play URL / cmdline; `@flag_on` normalises `1/true/on/yes`.

### `@boot()`
Resets counters, applies runtime options (turbo, 1200 fps, hq pen, no limits),
parses flags, lays out, clears tty, resets keyboard, builds the font, loads
`/etc/antknl.conf`, resets fs/proc/mem/env, boots the disk/users, logs in, then
runs the shell or `@wm_init`.

### `@sched_loop()`
Called every tick: advances uptime, samples load, runs `@proc_sched`, fires
`sched_tick`.

## Config (`cfg`)

### `@cmd_cfg()`
Accepts `cfg KEY [VALUE]`, `cfg show`, `cfg save`. Keys:

| key | meaning |
|---|---|
| `theme NAME` | palette |
| `font N` | `1`, `1.5`, `2`, `3` |
| `tight 0/1` | 5px vs 6px advance |
| `wrap 0/1` | word wrap |
| `syntax 0/1` | syntax highlight |
| `osk 0/1` | on-screen keyboard |
| `quiet 0/1` | boot noise |
| `morelog 0/1` | verbose logging |
| `css 0/1` | page colours in browse |
| `topbar 0/1` | top bar |
| `image 1..4` | inline image quality |
| `size WxH` / `stage WxH` | stage size |
| `proxy on/off` | enable proxy |
| `proxyurl URL` | proxy URL (enables) |
| `termurl URL` / `bridge URL` | terminal bridge URL |

`@cfg_save` writes `/etc/antknl.conf`; `@cfg_load` reads it at boot and records
`cfg_applied`/`cfg_size_file`.

### `@cfg_show()` / `@cfg_src()` / `@stage_src()`
Print the effective config and where each value came from.

## Themes

| Block | Purpose |
|---|---|
| `@theme_index(p_name)` | name → palette index |
| `@theme_apply(p_i)` | load palette into `t_pal` |
| `@theme_load()` | read `/etc/theme` |
| `@theme_read_file(p_text)` | parse a theme file |
| `@theme_user()` / `@theme_write_user(p_name)` / `@theme_save()` | user themes |

13 built-in palettes: mint, indigo, mauve, orchid, lilac, lavender, purple,
grape, charcoal, magenta, petal, sky, butter.

## Disk / users / vault

| Block | Purpose |
|---|---|
| `@disk_exists(p_path)` | does the disk image exist |
| `@disk_sync()` | persist `disk_vfs` |
| `@disk_boot()` | restore/mount the disk and home |
| `@vault_create(p_user)` / `@vault_login(p_user)` | encrypted home vault |
| `@user_exists(p_name)` | `/etc/passwd` lookup |
| `@passwd_ino()` | inode of `/etc/passwd` |
| `@cmd_adduser` / `@cmd_rmuser` / `@cmd_passwd` / `@cmd_su` | user management |

Home passwords are XOR/obfuscated with `pwd_mask`; `home_auth` tracks login.

## Builtin details (selected)

### Files
- `cmd_ls` — long format via `ls_one`, names via `ls_name`
- `cmd_cd` — resolves with `@fs_resolve`, updates `sh_cwd`
- `cmd_cat` — `@fs_read`, supports short files
- `cmd_cp`/`cmd_mv` — `@fs_copy_tree`, `@fs_remove`
- `cmd_find` — recursive `@fs_find`
- `cmd_df` — `@fs_used_bytes` / totals
- `cmd_mount` — `mnt_*` tables

### Process
- `cmd_ps` / `cmd_top` — `@proc_table`
- `cmd_fork` / `cmd_wait` / `cmd_kill` — spawn, wait, signal
- `cmd_sleep` — yield until timer
- `cmd_free` — `@mem_free_kb`

### Text
- `cmd_grep`, `cmd_head`, `cmd_tail`, `cmd_sort`, `cmd_wc`
- `@count_words(p_s)`

### System
- `cmd_uname` — PO​SIX shape
- `cmd_dmesg` — `dmesg_buf`
- `cmd_sys` — sysctl-like info
- `cmd_services` — probe proxy (`proxy_url`) and bridge (`bridge_url`)
- `cmd_time` — uptime/clock

### Apps
- `cmd_walk` — full-screen editor (`walk_*` state, `@walk_*` render/keys)
- `cmd_pong` — paddle game
- `cmd_banner`/`big_text`, `cmd_neofetch`, `cmd_logo`
- `cmd_dbout` — debug transcript pager
- `cmd_sel` — selection/copy (`sel_*`, `clip_copy`)
- `cmd_inputs`/`cmd_keys`/`cmd_kbdlog` — input diagnostics

### Power
- `cmd_reboot` → `reboot_flag=1`; `cmd_shutdown` → `powered_off=1`;
  `cmd_panic`/`panic` → `panicked=1` and a panic banner.

## Top bar

`top_on`, `top_app`, `top_sub`, `top_extra`, `top_close`, `top_dirty`; drawn by
`@draw_top`. `@top_set`/`@top_shell`/`@top_extra_text` set the label;
`@cmd_topbar` toggles it.
