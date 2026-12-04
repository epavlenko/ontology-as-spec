# #29 Findings filed: a quoted path of evidence with spaces in its name

Narrow round 3 of the review of the result of task enforcement-gates-reporting left one rare finding, filed here for later: a file whose name holds a space, which this repository's own files never do.

The reviewer's reproduction: a fixture committed `source file.go`, then gave the evidence line `` `source file.go:1` ``. `done.mjs` exited 1 with `EVIDENCE_UNNAMED` and wrote no record of done, since `evidenceNamed` in `tools/ont-check/review-rounds.mjs` splits a line on white space before it strips the quotes, so the lookup in the tree of the commit never sees the whole path. Expected: a record of done, since the file is in the tree. The same holds for a refused acceptance written by `round.mjs record`. Until it is fixed, name such a file by a path without spaces, or by the check of the catalogue that holds it.

## Slice

IDs: `field.task-result.evidence`, `field.review-round.acceptance-evidence`.

## Out of scope

Nothing.

## Depends on

Task enforcement-gates-reporting.

## Pre-authorized

Nothing.
