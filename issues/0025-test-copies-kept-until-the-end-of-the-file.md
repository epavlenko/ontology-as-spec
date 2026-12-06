# #25 Findings filed: a test file keeps every copy of the repository until it ends

Status: closed

On 2026-12-03 a local run of `node --test tools/ont-check/test/tests-evidence.test.mjs` on a branch of goal `enforcement` made 422 copies of the repository, `ont-audit-copy-*` under the system's temporary directory (about 4 GB), within ten minutes, and filled that directory, which on the machine of the run is memory shared by every other run; it was stopped twice. The copies come from the audit pass (`tools/ont-check/test/audit-rows.audit.mjs`, `temp("ont-audit-copy-")`), and the files that make them remove them only in one `after()` at their end (`tests-evidence.test.mjs`: `const temps`, `after(() => temps.forEach(…))`), so every copy of a run lives until the run ends.

Fix: remove each copy as soon as its case ends (a `t.after` per case, or one copy reused and reset between cases), so that a run holds at most the copies of the cases running at once; and a test that runs the audit pass with many fixtures asserts that the count of `ont-audit-copy-*` after each case is back to the count before it.

Until it is fixed, the agents of goal `enforcement` run this file only in CI.

Closed by task enforcement-test-copies: the tests of the approach take `test` and `temp` from `tools/ont-check/test/temps.mjs`, which runs each case and subtest in a scope of its own and removes the directories it makes when it ends; a cache several cases read is made under `shared` and removed when its file ends, and a copy a run kept for its content makes for itself, in the audit pass, is dropped by that run when it is done. `tools/ont-check/test/test-copies.test.mjs` holds the class: it reads every file of the directory by what it imports, not by the names it calls, and refuses `mkdtemp` under any name outside `temps.mjs`, `node:fs` imported whole or either `node:fs` or `node:test` loaded by `require` or a dynamic import, `after()` of `node:test` under any name or through a namespace in a file with no shared work, a list of directories removed at the end of the file, and a copy made outside a case that its maker does not drop; it runs a small file on `temps.mjs` to show the scopes. A removal that keeps failing is filed apart, in #31.

## Slice

IDs: `derived.report-proven`.

## Out of scope

Nothing.

## Depends on

Task enforcement-test-time.

## Pre-authorized

Nothing.
