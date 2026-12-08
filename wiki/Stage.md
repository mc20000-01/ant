# Stage (`Stage/main.fractch`)

The Stage is the project's memory. It holds every global variable and list and
the extension imports. Nothing here is logic; it is **declarations only** plus
the initial table contents.

## Extensions (`use` lines)

Built-in (MistWarp provides them, no URL):

```
use "pen";
use "rotur";
use "roturEconomy";
use "roturKeys";
use "roturStatus";
use "roturSocial";
use "roturShop";
use "roturFiles";
```

URL-loaded (repo-hosted at `https://sandisk.rotur.page/extensions/`):

| name | file | purpose |
|---|---|---|
| `mistiumoriginchats` | `OriginChats.js` | OriginChats client |
| `roturCall` | `roturVoice.js` | Rotur Voice/call |
| `keylog` | `keylog.js` | key capture + glyph index + screen size |
| `jsrun` | `jsrun.js` | page widgets |
| `net` | `net.js` | fetch/proxy/bridge |
| `antrotur` | `rotur.js` | docs/Sable/notebook/reminders/token auth |
| `antdocs` | `rotur-docs.js` | offline Rotur docs |
| `img2bmp` | `img2bmp.js` | image → pen cells |

Third-party (upstream URLs): `MistiumEval` (EvalPlus), `zxmushroom63searchparams`,
`drives`, `MistKeyHistoryExtension`, `terminal`, `advancedtimers`, `iframePlus`,
`MistiumPython`, `githubAPI`, `InputManager`, `runtimeoptions`.

> Note: `roturGroups` is intentionally **not** imported.

## Sprite declarations

```
stage tempo 30 volume 100 video off transparency 0;
sprite "Kernel" at 0,0 hidden;
sprite "Draw" at 0,0 hidden;
sprite "Terminal" at 0,0 hidden;
sprite "Process" at 0,0 hidden;
costume "bg" file "assets/bg.svg";
```

## Variable groups

### Identity / boot
- `hostname="antknl"`, `kernel_version="1.0.0"`, `build_id`, `kernel_release`, `kernel_banner`
- `tick`, `boot_tick`, `reboot_flag`, `powered_off`, `panicked`, `shell_running`, `tracing`
- `boot_cmdline`, `boot_quiet`, `boot_osk`, `quiet_boot`, `boot_morelog`, `boot_theme`, `boot_tui`, `boot_window`, `boot_gfx`, `boot_user`, `boot_wrap`, `boot_syntax`
- `boot_ms`, `stage_note`, `status_line`

### Layout / font
- `tty_rows=19`, `tty_cols=38`, `font_px=1.5`, `t_px=1.5`
- `t_x0`, `t_top`, `t_adv`, `t_line`, `t_status`, `t_bar_h`, `t_bar_y`
- `stage_w=480`, `stage_h=360`, `kbd_cap=70`
- `font`, `font_chars`, `font_rows`; `t_pal`, `theme_names`, `theme_flat`, `theme_cur`, `theme_tmp`

### Console
- `tty_log` (all output lines), `tty_cur` (current line), `tty_scroll`, `tty_dirty`, `tty_force`, `tty_shown`, `tty_col`
- `dmesg_buf`, `bar_dirty`, `bar_note`, `live_pend`, `cur_c`, `cur_r`
- `term_hist`, `hist`, `trace_buf`, `help_name`, `help_desc`

### Keyboard
- `kbd_line`, `kbd_hist_i`, `kbd_osk`, `kbd_held`, `kbd_names`, `kbd_chars`, `kbd_tokens`, `kbd_spec`, `kbd_ext`, `kbd_dom`, `kbd_dom_ok`, `kbd_dbg`
- `kbd_raw`, `osk_down`, `osk_custom`, `osk_off`, `kb_want`

### Shell
- `sh_cwd`, `sh_uid`, `sh_user`, `sh_arg_from/to`, `sh_capture`, `sh_redir`, `sh_redir_ino`, `sh_status`, `sh_depth`, `sh_script_lines`
- `sh_tok`, `sh_tok_raw`, `sh_out`, `sh_pipe`, `sh_in`, `sh_lines`, `tmp_list`, `scratch_a`, `scratch_b`

### Filesystem
- `fs_name`, `fs_parent`, `fs_kind`, `fs_data`, `fs_mode` (parallel inode tables)
- `fs_next`, `pwd_mask`, `disk_state`, `disk_vfs`, `disk_home`, `disk_saved`, `home_auth`

### Users / auth
- `user_exists` block helpers; `disk_*`, `vault_*` (in kernel), `acct_lines`, `acct_f`

### Processes / memory
- `proc_pid`, `proc_ppid`, `proc_name`, `proc_state`, `proc_prio`, `proc_cpu`, `proc_mem`, `proc_cwd`, `proc_cmd`, `proc_work`, `proc_wake`, `proc_exit`
- `proc_running`, `proc_urun`, `proc_srun`, `proc_spawned`, `proc_next`
- `mem_total=256`, `mem_page_kb=4`, `mem_used`, `mem_frames`, `mem_faults`, `mem_frees`, `mem_pages`
- `cpu_user`, `cpu_sys`, `cpu_idle`, `ctx_sw`, `irq_timer`, `irq_kbd`
- `load1`, `load5`, `load15`, `load_sum`, `load_n`, `load_t`

### Environment / mounts
- `env_key`, `env_val`, `mnt_dev`, `mnt_dir`, `mnt_fs`

### Rotur app
- `rotur_on`, `rotur_page`, `rotur_page_arg`, `rotur_title`, `rotur_sel`, `rotur_top`, `rotur_b_top`
- `rotur_rows`, `rotur_akind`, `rotur_aarg`, `rotur_body`, `rotur_back`, `rotur_note`, `rotur_tok`, `rotur_user`

### Browse / web
- `web_on`, `web_sel`, `web_url`, `web_ok`, `web_links`, `web_hist`, `web_rows`, `web_row`, `web_dirty`, `web_painted`, `web_saved_theme`, `web_css`, `web_fg`, `web_bg`
- `web_mx`, `web_my`, `web_click`, `web_hover`, `web_down`, `web_sb_down`
- `render_on`, `pv_shown`, `pv_s_shown`, `fav_host`, `fav_cols`, `fav_cells`
- Browse window browser: `ab_fwd`, `ab_focus`, `ab_edit`, `ab_sel`, `ab_caret`, `ab_view`, `ab_vis`, `ab_render`, `ab_frame_ok`, `app_iframe_need`, `ab_fx1/fx2/fy1/fy2`, `ab_fz`, `ab_fmin`; page-shortcut flag `br_keys_ok`

### Images
- `img_on`, `img_want`, `img_done`, `img_cols`, `img_dens`, `img_cells`
- `tty_img_row`, `tty_img_start`, `tty_img_cols`, `tty_img_cells`, `tty_img_tmp`, `tty_img_h`, `tty_img_step`, `tty_img_w`, `tty_img_sub`, `tty_img_steps`, `cfg_image`

### Window manager / gfx
- `wm_on`, `wm_split`, `wm_launcher`, `wm_lsel`, `wm_focus`, `wm_app`, `wm_scr`
- `wm_task`, `wm_term`, `wm_term_top`, `wm_tfollow`, `wm_term_in`, `wm_hist`, `wm_hi`, `wm_cwd`
- `wm_web`, `wm_wtop`, `wm_wurl`, `wm_wtitle`, `wm_winput`, `wm_wedit`
- `wm_rot`, `wm_rarg`, `wm_rtop`, `wm_rsel`, `wm_rmode`, `wm_rtitle`
- `gfx_pixel`, `gfx_full`, `gfx_dirty`, `gfx_op`, `gfx_x`, `gfx_y`, `gfx_w`, `gfx_h`, `gfx_color`, `gfx_text`
- `mouse_x`, `mouse_y`, `mouse_down`, `win_x`, `win_y`, `win_drag`, `win_down`, `drag_ox`, `drag_oy`
- `sb_on`, `sb_total`, `sb_rows`, `sb_off`, `sys_scrollbar`

### Config / services
- `cfg_applied`, `cfg_size_file`, `cfg_tight`, `proxy_on=1`, `proxy_url="http://127.0.0.1:8787/"`, `bridge_url="http://127.0.0.1:3050"`

### Selection / clipboard / walk
- `sel_on`, `sel_drag`, `sel_r1/c1/r2/c2`, `clip_want`
- `walk_lines`, `walk_held`, `walk_r`, `walk_c`, `walk_top`, `walk_dirty`, `walk_quit`, `walk_name`, `walk_path`, `walk_msg`, `walk_hi_on`, `walk_wrap`, `walk_left`, `walk_cv`, `walk_sw`, `walk_sx`, `walk_on`, `kbd_dom_prev`

### Games / misc
- `paddle`, `pong_quit`, `sig_int`, `status_dirty`, `status_tick`, `status_sig`, `osk_sig`

## The font

`font` is 95 glyphs, each 7 rows of 5 bits separated by `/`. Index 1 is space
(ASCII 32), index 95 is `~`. `@font_build` in Kernel splits it into `font_rows`,
where glyph `i` row `r` is `item(font_rows, (i-1)*7 + r)`.

## The `_twconfig_` comment

The trailing `comment` embeds the TurboWarp project settings:
`{"framerate":1200,"runtimeOptions":{"miscLimits":false},"turbo":true,"hq":true,"warpTimer":true}`.
Do not edit by hand; `@boot()` re-applies the same options through the
`runtimeoptions` extension.
