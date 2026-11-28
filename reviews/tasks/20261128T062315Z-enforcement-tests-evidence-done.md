Seal: v1 0c27c70cf50e47450a4e2c4b96abe269a75458157c39a9956c9f737a665c08ef
Record: done
Task: enforcement-tests-evidence
Commit: 5a4990558ffbdef50a3bd8d9a9527e6b82530079
Statement-hash: 384a7a048913bc6169345f85389317afa7df6cc75e5aa42fcf2668d1dab1af6e
Budget-new-input: 28000000
Budget-output: 3200000
Budget-reserve: 1.5
Goal: enforcement
Time: 2026-11-28T06:23:15Z
Checks:
- npm test · pass
- npm run --silent test:judged · pass
- npm run --silent test:judged-records · pass
Evidence:
- The table of the audit rows, item 8: tools/ont-check/test/audit-selection.json, 105 rows, the ID set of issue 0022; its tests in tools/ont-check/test/tests-evidence.test.mjs, the table test and the fixture test, pass in npm test
- The judged run on the work commit: 5 judged tests passed, none skipped; its records Origin: judged in example/verify/runs of the clone, read by npm run --silent test:judged-records
