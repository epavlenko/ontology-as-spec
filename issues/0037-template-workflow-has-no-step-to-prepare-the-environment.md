# #37 The template of the full check has no place for the project's own environment

Status: open

`templates/.github/workflows/ont-check.yml` sets up Node only and runs the project's test command as one command, `run: $ONT_TEST`, with no shell around it. A project whose tests need another runtime or tool on the runner, such as a second JavaScript runtime, has no place for it: a step of its own makes its workflow differ from the template's, and `tools/ont-check/adopt.mjs` then stops with `INSTALL_STOPPED` on every later run. An adopting project moved such a step into its test command instead.

Expected: the template names where a project prepares its environment, a value of the project the command writes or a documented use of the test command, so that the installed workflow stays the template's.

## Slice

IDs: `action.install-checks`, `rule.copy-verified-in-ci`.

Why now: a project with tests beyond Node meets it when it adopts the checks.

## Out of scope

- Any change of what the command refuses: a file of the project that differs from the template's still stops it.

## Depends on

Nothing open.

## Pre-authorized

Nothing.
