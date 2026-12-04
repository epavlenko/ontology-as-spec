# #28 Findings filed: paths outside ASCII at the record of done

Round 1 of the review of the result of task enforcement-gates-done-commit left one rare finding, filed here for later: a project that names files outside ASCII; this repository's own work is English.

The reviewer's reproduction, at commit `bf2eef29`: a statement with `Paths: help/`, its own committed file `help/café.md`, a clean tree. `done.mjs` read the commits of the task by `git log --name-only`, newline-delimited, which Git quotes, so it exited 1 with `DONE_NOT_COMMITTED`, naming `"help/caf\303\251.md"`; expected, a record of done, since the file is within `help/`.

The fix of another finding of the same round, a merge commit read by what its resolution changed, reads the paths of every commit of the task by `git diff --name-only -z` and `git ls-tree -z`, NUL-delimited, and Git does not quote those. What is left: a row of `check.task-result.foreign-files` with a path outside ASCII within `Paths:`, which writes the record, and one outside them, which is refused naming the path as it is; until then no test holds it.

## Slice

IDs: `rule.commit-finished-work`, `field.task-statement.paths`.

## Out of scope

Nothing.

## Depends on

Task enforcement-gates-done-commit.

## Pre-authorized

Nothing.
