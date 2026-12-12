# #35 The install command leaves the template's tool directory in a comment of the full check's workflow

Status: open

`tools/ont-check/adopt.mjs` writes the project's values into the `env` of `templates/.github/workflows/ont-check.yml` only; the comment at the top of that workflow still names `tools/ontology-as-spec`, the template's directory of the tool, in the example of the test command. In a project whose copy of the tool lives elsewhere, the installed comment names a directory the project does not have, and a project that corrects the comment by hand makes its workflow differ from the template's, so a later run of the command stops with `INSTALL_STOPPED`. Found when an adopting project ran the command a second time.

Expected: the command writes the project's directory of the tool wherever the template names the template's, comments included, or the comment names no directory.

## Slice

IDs: `action.install-checks`.

Why now: a project with its own directory of the tool either keeps a misleading comment or cannot run the command again.

## Out of scope

- Any change of what the command refuses: a file of the project that differs from the template's still stops it.

## Depends on

Nothing open.

## Pre-authorized

Nothing.
