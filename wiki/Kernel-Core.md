# Kernel core blocks (`Kernel/main.fractch`, part 1)

This page documents the low-level blocks that everything else builds on:
strings, lists, console, filesystem, memory, processes, environment and output.

## Strings / helpers

| Block | Purpose |
|---|---|
| `@substr(p_s, p_a, p_b)` | substring inclusive indices |
| `@idx(p_h, p_n)` | 1-based index of `p_n` in `p_h`, 0 if absent |
| `@trim(p_s)` | strip leading/trailing spaces |
| `@starts(p_s, p_p)` | true if `p_s` starts with `p_p` |
| `@padr(p_s, p_w)` / `@padl(p_s, p_w)` | right/left pad to width |
| `@rep(p_c, p_n)` | repeat a character `p_n` times |
| `@has(p_hay, p_needle)` | case-insensitive contains helper |
| `@is_num(p_s)` | true if the string parses as a number |
| `@num_from(p_s)` | first numeric run of `p_s` as a number |
| `@lc(p_s)` | lowercase |
| `@escp(p_s)` / `@unesc(p_s)` | escape/unescape `\n \t \\` |
| `@split_ch(p_s, p_ch)` | split a string on a single character |

## Generic list helpers

These index into named tables (`sh_*`, `tmp_list`, …) by name, because Fractch
cannot pass a list by reference.

| Block | Purpose |
|---|---|
| `@list_len(p_which)` | length of a named table |
| `@list_get(p_which, p_i)` | item `p_i` of a named table |
| `@list_clear(p_which)` | clear a named table |
| `@list_push(p_which, p_v)` | append to a named table |
| `@copy_list(p_src, p_dst)` | deep copy between named tables |
| `@join_list(p_src)` | join a named table into one string |
| `@split_lines(p_text, p_dst)` | split text on newlines into a named table |
| `@sort_tmp()` | sort `tmp_list` in place |
| `@glob(p_name, p_pat)` | shell glob match |

## Console / tty

| Block | Purpose |
|---|---|
| `@tty_clear()` | reset `tty_log`, repaint force |
| `@tty_clear_soft()` | clear current line only |
| `@term_add(p_s)` | append a raw line to `tty_log` |
| `@tty_newline()` | commit `tty_cur`, advance `tty_col` |
| `@tty_put(p_s)` | write text at the cursor with markers |
| `@tty_write(p_text)` | high-level write that handles markers/newlines |
| `@mark_run(p_s, p_i, p_m)` | run of consecutive style markers |
| `@is_mark(p_d)` | true if `{n}` style marker |
| `@isdig_k(p_ch)` | ASCII digit test |
| `@tty_img_put(p_s)` / `@tty_img_line(p_url)` | reserve rows and fetch an inline image |
| `@img_step()` | image advance helper |
| `@println(p_s)` | print + newline |
| `@kstamp()` | kernel timestamp string |
| `@klog(p_msg, p_echo)` | dmesg log, optionally echo |

### `@ansi_apply(p_s)`
Translates ANSI SGR sequences (`ESC[…m`) into console `{n}` colour markers so
`term`/`termenter` output is coloured. Called by `@emit`, `@emitln`, and
`@wm_term_add`.

## Filesystem

Inode tables are parallel lists: `fs_name`, `fs_parent`, `fs_kind`, `fs_data`,
`fs_mode`. Kind is `dir` or `file`.

| Block | Purpose |
|---|---|
| `@fs_reset()` | build the initial tree (`/`, `/bin`, `/etc`, `/home`, `/proc`, `/dev`, `/tmp`, `/var`) |
| `@fs_add(p_par, p_name, p_kind, p_data, p_mode)` | allocate one inode |
| `@fs_child(p_dir, p_name)` | look up a child inode |
| `@fs_kindof/nameof/isdir(p_ino)` | inode accessors |
| `@fs_basename/dirname(p_path)` | path components |
| `@fs_resolve(p_cwd, p_path)` | resolve `.`/`..`/absolute to an inode |
| `@fs_path(p_ino)` | full path of an inode |
| `@fs_triplet(p_n)` | printable path component |
| `@fs_permstr(p_ino)` | `rwxr-xr-x` string |
| `@fs_size(p_ino)` | byte size |
| `@fs_read(p_ino)` / `@fs_write(p_ino, p_text, p_append)` | read/write file |
| `@fs_mkdir(p_path)` / `@fs_mkfile(p_path)` | create dir/file |
| `@fs_first_child(p_dir)` | first child inode |
| `@fs_rmtree(p_ino)` / `@fs_remove(p_ino)` | remove subtree/inode |
| `@fs_count_children(p_dir)` | child count |
| `@fs_used_bytes()` | total used bytes |
| `@fs_copy_tree(p_src, p_dst_par, p_name)` | recursive copy |
| `@fs_find(p_ino, p_base, p_pat)` | recursive find |
| `@fs_export()` / `@fs_export_home(p_user)` / `@fs_import(p_text)` | serialise/restore the disk |

## Memory / processes

| Block | Purpose |
|---|---|
| `@mem_reset()` | initialise `mem_frames`, counters |
| `@mem_recount()` | recompute used pages |
| `@mem_alloc(p_pid, p_n)` / `@mem_release(p_pid)` | per-pid frame accounting |
| `@mem_largest()` / `@mem_free_kb()` / `@mem_total_kb()` | allocator stats |
| `@proc_text(p_key)` / `@proc_reset()` | process table helpers |
| `@proc_spawn(p_ppid, p_name, p_cmd, p_work, p_prio)` | create a task row + clone |
| `@proc_slot(p_pid)` | index of a pid |
| `@proc_state_letter(p_state)` | `R`/`S`/`Z` |
| `@proc_sched()` | one scheduler pass |
| `@proc_reap(p_pid)` | reap zombies |
| `@proc_uptime()` / `@fmt_load(p_v)` / `@load_sample()` / `@proc_load()` | load average |
| `@proc_table(p_long)` / `@proc_top()` | `ps` / `top` output |
| `@cpu_pct()` | CPU usage percentage |
| `@proc_kill(p_pid, p_sig)` | signal a task |

`Process` clones read `spawn_pid`, `spawn_work`, `spawn_name` on clone and
decrement `proc_work[slot]` on every `sched_tick`.

## Environment

| Block | Purpose |
|---|---|
| `@env_reset()` | default env |
| `@env_set(p_k, p_v)` / `@env_get(p_k)` | env access |
| `@sc(p_name)` | config scalar read |

## Output

| Block | Purpose |
|---|---|
| `@emit(p_s)` / `@emitln(p_s)` | write to tty (with ANSI translate) |
| `@errln(p_s)` | write in the error colour |

Everything user-visible goes through `@emit`/`@emitln`, which write into
`tty_cur`/`tty_log` and set `tty_dirty=1` so Draw repaints.
