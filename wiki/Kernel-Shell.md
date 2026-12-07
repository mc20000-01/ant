# Shell (`frsh`) blocks

The shell is a line-oriented interpreter: `@shell_loop` reads a line from
`kbd_line`, `@sh_run` tokenises and executes it, and `@sh_dispatch` maps the
command word to a `cmd_*` block.

## Parsing

| Block | Purpose |
|---|---|
| `@tokenize(p_line)` | split into `sh_tok` (unquoted) and `sh_tok_raw` (original); stops at an unquoted `#` (comment); emits `>`, `>>`, `<`, `|` as tokens |
| `@sh_nargs()` / `@sh_arg(p_k)` / `@sh_args(p_k)` / `@sh_raw_args(p_k)` | argument access |
| `@sh_scan()` | split pipes/redirections into `sh_pipe`, `sh_in`, `sh_out` |
| `@sh_stage(p_from, p_to, p_capture)` | run one pipeline stage |
| `@sh_run(p_line)` | tokenise + scan + run stages, set `sh_status` |
| `@cap_now()` | capture output into a variable |
| `@sh_prompt()` | build the prompt (`user@host:cwd$`) |
| `@shell_loop()` | the REPL: read, run, prompt |
| `@sh_load_lines(p_first)` / `@sh_script(p_ino)` | run a script file |
| `@sh_dispatch()` | command-word switch |
| `@sh_unknown()` | "command not found" |
| `@sh_script_arg(p_k)` | script positional args |

### Tokenizer notes
- Quotes toggle `inq`; quoted text is kept verbatim in `sh_tok` but
  `sh_tok_raw` keeps the original substring.
- `#` at `inq==0` ends the line (comments).
- `>>` is emitted as one token.

## `@shell_loop` structure

```
local line = "";
net.configure(PROXY: proxy_url, BRIDGE: bridge_url);
until powered_off == 1 || reboot_flag == 1 {
  @sh_prompt();
  wait until kbd_line ends with ENTER ...   // Terminal delivers a line
  line = kbd_line without ENTER; kbd_line = "";
  if length(line) > 0 { append(hist, line); @sh_run(line); }
  @tty_dirty = 1;
}
```

(Exact waits depend on the input path: `boot_tui` uses `ask`, otherwise the
`kbd_*` queues from Terminal.)

## Builtins (`@sh_dispatch` targets)

### Help / session
`cmd_help`, `cmd_man`, `cmd_history`, `cmd_exit`, `cmd_clear`, `cmd_echo`

### Files
`cmd_ls`, `cmd_cd`, `cmd_cat`, `cmd_touch`, `cmd_mkdir`, `cmd_rmdir`, `cmd_rm`,
`cmd_cp`, `cmd_mv`, `cmd_chmod`, `cmd_stat`, `cmd_find`, `cmd_df`, `cmd_mount`,
`ls_name`, `ls_one`

### Process
`cmd_ps`, `cmd_kill`, `cmd_fork`, `cmd_wait`, `cmd_sleep`, `cmd_free`, `cmd_top`

### Text processing
`cmd_grep`, `cmd_wc`, `count_words`, `cmd_head`, `cmd_tail`, `cmd_sort`

### Kernel / info
`cmd_uname`, `cmd_id`, `cmd_date`, `cmd_dmesg`, `cmd_env`, `cmd_export`,
`cmd_trace`, `cmd_sys`, `cmd_services`, `cmd_time`, `cmd_whoami`

### Shell / scripts
`cmd_sh`, `cmd_source`, `cmd_alias`, `cmd_history`

### Theme / display
`cmd_theme`, `theme_index`, `theme_apply`, `theme_load`, `theme_read_file`,
`theme_user`, `theme_write_user`, `theme_save`, `cmd_font`, `cmd_banner`,
`cmd_clock`, `cmd_logo`, `logo_default`, `logo_upgrade`, `cmd_neofetch`,
`cmd_dbout`, `dbout_add`, `dbout_proc`, `dbout_draw`, `dbout_build`, `pager_run`,
`bits_dots`, `big_text`

### Apps / games
`cmd_pong`, `game_keys`, `cmd_walk`, `walk_*`, `cmd_sel`, `cmd_keys`,
`cmd_kbdlog`, `cmd_inputs`, `cmd_button`, `cmd_img`, `cmd_render`, `cmd_browse`,
`cmd_topbar`, `web_*`, `img_show`

### Config / boot
`cmd_cfg`, `cfg_ino`, `cfg_save`, `cfg_load`, `cfg_src`, `cfg_show`,
`cfg_restyle`, `boot_parse`, `boot_size`, `size_q`, `url_flag`, `flag_on`,
`boot_conf`, `stage_src`, `layout`

### Power / panic
`cmd_panic`, `cmd_reboot`, `cmd_shutdown`, `panic`, `kbd_reset`

### Users / auth
`cmd_adduser`, `cmd_rmuser`, `cmd_passwd`, `cmd_su`, `user_exists`, `passwd_ino`,
`vault_create`, `vault_login`, `disk_boot`

### Networking / host
`cmd_term`, `cmd_py`, `cmd_js`, `cmd_js_text`, `cmd_git`, `cmd_browse`

### Rotur
`cmd_rotur`, `cmd_rotur_oc`, `cmd_rotur_call`, `@rotur_*`

### Window / gfx
`cmd_termenter`, `cmd_window`, `cmd_gfx`, `cmd_gfxmode`, `cmd_gfxdev`,
`@wm_*`, `@draw_gfx_*`, `@gfx_*`

### Top bar
`cmd_topbar`, `top_set`, `top_shell`, `top_extra_text`

## Redirection & pipes

`@sh_scan` fills `sh_pipe`; `@sh_stage` runs each stage, feeding the previous
stage's `sh_out` into `sh_in`. `>` / `>>` write to `sh_redir_ino` via
`@fs_write`. `@sh_run` resets `sh_status` to the last stage's exit code.
