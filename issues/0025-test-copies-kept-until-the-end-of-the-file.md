# #25 Findings filed: a test file keeps every copy of the repository until it ends

On 2026-12-03 a local run of `node --test tools/ont-check/test/tests-evidence.test.mjs` on a branch of goal `enforcement` made 422 copies of the repository, `ont-audit-copy-*` under the system's temporary directory (about 4 GB), within ten minutes, and filled that directory, which on the machine of the run is memory shared by every other run; it was stopped twice. The copies come from the audit pass (`tools/ont-check/test/audit-rows.audit.mjs`, `temp("ont-audit-copy-")`), and the files that make them remove them only in one `after()` at their end (`tests-evidence.test.mjs`: `const temps`, `after(() => temps.forEach(…))`), so every copy of a run lives until the run ends.

Fix: remove each copy as soon as its case ends (a `t.after` per case, or one copy reused and reset between cases), so that a run holds at most the copies of the cases running at once; and a test that runs the audit pass with many fixtures asserts that the count of `ont-audit-copy-*` after each case is back to the count before it.

Until it is fixed, the agents of goal `enforcement` run this file only in CI.

## Slice

IDs: `derived.report-proven`.

## Depends on

Task enforcement-test-time.
