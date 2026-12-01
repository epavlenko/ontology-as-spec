Seal: v1 51a4dbfceedeb3be9161c17679a4e6d60f83f0b21bdc8740bec1c7e9fcfa85d3
Record: done
Task: enforcement-tests-evidence
Commit: 6eee035cf389e669f7384e73895a1c2ddc67aaa5
Statement-hash: 384a7a048913bc6169345f85389317afa7df6cc75e5aa42fcf2668d1dab1af6e
Budget-new-input: 28000000
Budget-output: 3200000
Budget-reserve: 1.5
Goal: enforcement
Time: 2026-11-28T12:32:42Z
Checks:
- npm test · pass
- npm run --silent test:judged · pass
- npm run --silent test:judged-records · pass
Evidence:
- The table of the audit rows, item 8: tools/ont-check/test/audit-selection.json, 105 rows, the ID set of issue 0022; its tests in tools/ont-check/test/tests-evidence.test.mjs, the table test and the fixture test, pass in npm test
- The judged run on the work commit: 5 judged tests passed, none skipped; its records Origin: judged in example/verify/runs of a separate clone of the branch, which JUDGE_RECORDS names, read by npm run --silent test:judged-records
