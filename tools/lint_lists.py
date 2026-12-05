#!/usr/bin/env python3
"""Fail on list operations aimed at a custom-block parameter or a local.

Scratch has no list parameter: `append(p_dst, x)` inside a custom block writes
to a list *named* p_dst, never to the list the caller passed. Fractch packs it
as data_addtolist with LIST ["p_dst", "p_dst"], so the caller's list stays
untouched and the bug is invisible in the editor. That is exactly how /proc
ended up blank in dbout and why saved settings stopped loading.

List operations must name a real list (a Stage global) or go through a helper
that maps a list *name* onto the real list (see @list_push and friends in
Kernel/main.fractch).

The packed project.json is checked too: every LIST field must name a list the
project actually declares, which is what catches a phantom list that only
exists because a custom block parameter was used as one. Pass --sb3 PATH (or a
project.json) to scan a build instead of the source tree.

Usage: python3 tools/lint_lists.py [root]
       python3 tools/lint_lists.py --sb3 antknl.sb3
Exit status 1 when a violation is found, 0 otherwise.
"""

import json
import os
import re
import sys
import zipfile

LIST_FUNCS = (
    "append", "delete", "insert", "replace", "clear",
    "item", "get", "hasItem", "indexOf", "showList", "hideList",
)

IDENT = r"[A-Za-z_][A-Za-z0-9_]*"
CALL_RE = re.compile(r"\b(" + "|".join(LIST_FUNCS) + r")\s*\(\s*(" + IDENT + r")\s*(?=[,)])")
LENGTH_RE = re.compile(r"\b(" + IDENT + r")\.length\b")
DEF_RE = re.compile(r"^def\s+@(" + IDENT + r")\s*\((.*)\)")
LOCAL_RE = re.compile(r"^\s*local\s+(" + IDENT + r")\s*=")


def strip_block_comments(text):
    """Blank out /* ... */ while keeping line numbers and string contents."""
    out = []
    depth = 0
    i = 0
    n = len(text)
    while i < n:
        two = text[i:i + 2]
        if depth == 0 and two == "/*":
            depth = 1
            out.append("  ")
            i += 2
            continue
        if depth == 1 and two == "*/":
            depth = 0
            out.append("  ")
            i += 2
            continue
        ch = text[i]
        if depth == 1:
            out.append("\n" if ch == "\n" else " ")
        else:
            out.append(ch)
        i += 1
    return "".join(out)


def param_names(spec):
    names = []
    for part in spec.split(","):
        part = part.strip()
        if not part:
            continue
        m = re.match(IDENT, part)
        if m:
            names.append(m.group(0))
    return names


def lint_file(path):
    with open(path, "r", encoding="utf-8") as fh:
        text = strip_block_comments(fh.read())
    problems = []
    func = None
    params = set()
    locals_ = set()
    for lineno, line in enumerate(text.split("\n"), 1):
        m = DEF_RE.match(line)
        if m:
            func = m.group(1)
            params = set(param_names(m.group(2)))
            locals_ = set()
            continue
        if func is not None and line.strip() == "}":
            func = None
            params = set()
            locals_ = set()
            continue
        if func is None:
            continue
        lm = LOCAL_RE.match(line)
        if lm:
            locals_.add(lm.group(1))
        shadowed = params | locals_
        for call in CALL_RE.finditer(line):
            target = call.group(2)
            if target in shadowed:
                problems.append(
                    (lineno, func, call.group(1) + "(" + target + ", ...)",
                     target)
                )
        for length in LENGTH_RE.finditer(line):
            target = length.group(1)
            if target in shadowed:
                problems.append(
                    (lineno, func, target + ".length", target)
                )
    return problems


def load_project(path):
    if zipfile.is_zipfile(path):
        with zipfile.ZipFile(path) as archive:
            with archive.open("project.json") as fh:
                return json.load(fh)
    with open(path, "r", encoding="utf-8") as fh:
        return json.load(fh)


def declared_lists(project):
    names = set()
    for target in project.get("targets", []):
        for value in target.get("lists", {}).values():
            if isinstance(value, list) and value:
                names.add(value[0])
    return names


def lint_packed(path):
    """Every LIST field in the build must point at a list the project declares.

    Scratch compiles append(p_dst, x) inside a custom block to
    data_addtolist with LIST ["p_dst", "p_dst"], and nothing is named p_dst:
    the block writes to a list created on the fly. The source linter catches
    the text; this catches the packed block, including anything the compiler
    synthesises or a different target ships.
    """
    project = load_project(path)
    names = declared_lists(project)
    problems = []
    for target in project.get("targets", []):
        for block_id, block in target.get("blocks", {}).items():
            if not isinstance(block, dict):
                continue
            field = block.get("fields", {}).get("LIST")
            if not isinstance(field, list) or not field:
                continue
            if field[0] not in names:
                problems.append(
                    (target.get("name", "?"), block_id,
                     block.get("opcode", "?"), str(field[0]))
                )
    return problems


def source_files(root):
    for dirpath, dirnames, filenames in os.walk(root):
        dirnames[:] = sorted(d for d in dirnames if not d.startswith("."))
        for name in sorted(filenames):
            if name.endswith(".fractch"):
                yield os.path.join(dirpath, name)


def main():
    argv = sys.argv[1:]
    if argv[:1] == ["--sb3"]:
        if len(argv) != 2:
            print("usage: lint_lists.py --sb3 PROJECT")
            return 2
        bad = lint_packed(argv[1])
        for target, block_id, opcode, name in bad:
            print("%s: target %s block %s (%s) uses undeclared list '%s'"
                  % (argv[1], target, block_id, opcode, name))
        if bad:
            print("lint_lists: %d packed list field(s) name no real list" % len(bad))
            return 1
        print("lint_lists: packed LIST fields all name declared lists")
        return 0
    root = argv[0] if argv else "."
    total = 0
    for path in source_files(root):
        rel = os.path.relpath(path, root)
        for lineno, func, op, target in lint_file(path):
            total += 1
            print("%s:%d: list parameter '%s' in @%s: %s"
                  % (rel, lineno, target, func, op))
            print("    pass a list name to a helper such as @split_lines "
                  "or @list_push, not the list itself")
    if total:
        print("lint_lists: %d list operation(s) on a parameter or local" % total)
        return 1
    print("lint_lists: no list parameters touched")
    return 0


if __name__ == "__main__":
    sys.exit(main())
