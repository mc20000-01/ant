# antknl wiki

antknl is a Unix-style kernel for Fractch/MistWarp: a monolithic kernel with a
real terminal, window manager, and app ecosystem, all driven from a single
Fractch project.

This wiki documents the system **block by block** so you can read it and rebuild
it from scratch.

## Start here

- [Architecture](Architecture.md) — sprites, boot order, data flow, coordinates
- [Rebuild](Rebuild.md) — the full from-scratch recipe
- [Getting started](Getting-Started.md) — run and build
- [Commands](Commands.md) — shell command reference
- [Boot flags](Boot-Flags.md)
- [Window manager](Window-Manager.md)

## Deep reference

- [Stage](Stage.md) — every global variable and list
- [Kernel core](Kernel-Core.md) — strings, lists, tty, fs, mem, proc, env
- [Kernel shell](Kernel-Shell.md) — tokenizer, dispatch, builtins
- [Kernel system](Kernel-System.md) — boot, config, themes, users, apps
- [Kernel Rotur](Kernel-Rotur.md) — the Rotur pager and native extensions
- [Kernel WM/gfx](Kernel-WM.md) — termenter, window/gfx, services
- [Draw](Draw.md) — the pen renderer, block by block
- [Terminal](Terminal.md) — the keyboard driver
- [Process](Process.md) — task clones and the scheduler handoff
- [Extensions](Extensions-Deep.md) — every extension's block surface

## Links

- Source (canonical): https://git.rotur.dev/SanDisk/ant
- Mirror: https://github.com/mc20000-01/ant
- Hosted: https://sandisk.rotur.page/
- Wiki: https://sandisk.rotur.page/wiki/
