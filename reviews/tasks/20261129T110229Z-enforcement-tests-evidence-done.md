Seal: v1 f1f2f4d60f8c476f9584b5161bcde8f5f854b99301dfdb8ed02443d8882d3367
Record: done
Task: enforcement-tests-evidence
Commit: c79df6f7c2c88afcdb4270fdc8ad44a2e4b8d223
Statement-hash: 89eb6e9508bad92ceefadf4da3177577144eaaa504a7c60cecec7affc9ae0e52
Budget-new-input: 100000000
Budget-output: 10000000
Budget-reserve: 1.5
Goal: enforcement
Time: 2026-11-29T11:02:29Z
Checks:
- npm test · pass
- npm run --silent test:judged · pass
- npm run --silent test:judged-records · pass
Evidence:
- The table of the audit rows, item 8: tools/ont-check/test/audit-selection.json, 105 rows, the ID set of issue 0022; its tests in tools/ont-check/test/tests-evidence.test.mjs, the table test and the fixture test, pass in npm test
- The judged run on the work commit: 5 judged tests passed, none skipped; its records Origin: judged in example/verify/runs of a separate clone of the branch, which JUDGE_RECORDS names, read by npm run --silent test:judged-records
