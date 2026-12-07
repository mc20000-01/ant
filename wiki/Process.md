# Process (`Process/main.fractch`)

One clone per userspace task. Sprite-local variables are per-clone, so each
worker remembers its own pid, name and remaining work.

## Sprite variables

- `p_pid`, `p_work`, `p_name`, `p_spawned`, `p_skip`

## Scripts

### `when flag`
Hide, reset `p_spawned`, `p_pid`, `p_work`, `p_name`.

### `when clone`
Hide, then read the Stage handoff variables:
- `p_pid = spawn_pid`
- `p_work = spawn_work`
- `p_name = spawn_name`
- `p_spawned = 1`, `p_skip = 0`

### `when broadcast sched_tick`
1. Look up the slot with `indexOf(proc_pid, p_pid)`.
2. If the slot is gone, `deleteClone`.
3. If state is `zombie`, `deleteClone`.
4. If `running`, compute a weight:
   - `proc_prio < 0` (kernel thread) → `w = 2`
   - `proc_prio > 0` (nice) → run every other tick (`p_skip % 2`)
   - else `w = 1`
5. Subtract `w` from `p_work`, write it back, add `w` to `proc_cpu`.
6. If `p_work <= 0`, mark `zombie`, set `proc_exit=0`, `p_spawned=0`,
   `deleteClone`.

## Handoff from Kernel

`@proc_spawn` sets `spawn_pid`, `spawn_ppid`, `spawn_work`, `spawn_prio`,
`spawn_name`, `spawn_cmd`, then `create clone of myself`. The clone picks these
up in `when clone`.

## Scheduler

`@proc_sched()` in Kernel advances the table (state transitions, wakeups) and
broadcasts `sched_tick`; the clones do the actual work decrement.
