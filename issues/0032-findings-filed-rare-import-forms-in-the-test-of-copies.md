# #32 Findings filed: rare import forms of node:fs pass the test of the class of test copies

Narrow round 3 of the review of the result of task enforcement-test-copies left one finding, filed here for later: the owning thread marked it a rare story, since a test file of this repository imports `node:fs` by its named exports, and none spells it the two ways below.

The reviewer's reproduction: a new test file that imports the whole module as `import { default as fs } from "node:fs"`, or as `import /* filesystem */ * as fs from "node:fs"` with a comment between `import` and `*`, then takes `mkdtempSync` by a computed property name and removes its directories at the exit of the process, passes the first case of `tools/ont-check/test/test-copies.test.mjs`. The same file with a plain `import * as fs from "node:fs"` is refused. The reading recognises the imports of the whole module by the spellings of a regular expression, not by the bindings of the import declaration. Expected: the test reads the bindings of every import of `node:fs`, or refuses any import of it whose form it does not parse, and a negative specimen of each of the two forms shows it. Until it is fixed, a reviewer of a new test file checks that it makes its directories with `temp()` of `tools/ont-check/test/temps.mjs`.

## Slice

IDs: `derived.report-proven`.

## Out of scope

Nothing.

## Depends on

Task enforcement-test-copies.

## Pre-authorized

Nothing.
