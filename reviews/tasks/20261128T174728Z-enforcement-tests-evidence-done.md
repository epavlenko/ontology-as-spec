Seal: v1 a0d26e76aee25b1bc7332fe51c92153ff0ea3088f1fa86dba52b6f95d367ba35
Record: done
Task: enforcement-tests-evidence
Commit: 60112815b1511efc6addde881c42b547a0aed10f
Statement-hash: e78af958720285d37b1ffe9af840b8a37d457cc6c6643344355896b9860bdfbf
Budget-new-input: 28000000
Budget-output: 3200000
Budget-reserve: 1.5
Goal: enforcement
Time: 2026-11-28T17:47:28Z
Checks:
- npm test · pass
- npm run --silent test:judged · pass
- npm run --silent test:judged-records · pass
Evidence:
- The table of the audit rows, item 8: tools/ont-check/test/audit-selection.json, 105 rows, the ID set of issue 0022; its tests in tools/ont-check/test/tests-evidence.test.mjs, the table test and the fixture test, pass in npm test
- The judged run on the work commit: 5 judged tests passed, none skipped; its records Origin: judged in example/verify/runs of a separate clone of the branch, which JUDGE_RECORDS names, read by npm run --silent test:judged-records
