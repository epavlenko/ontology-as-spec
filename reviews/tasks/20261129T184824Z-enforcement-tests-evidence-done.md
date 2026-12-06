Seal: v1 e8d33c655228184fad264948524a0c3939e044210b17e017b65c5db8dc0967dc
Record: done
Task: enforcement-tests-evidence
Commit: 8ea5065072d0da1e8de7a2478c062359b1bd94ec
Statement-hash: 89eb6e9508bad92ceefadf4da3177577144eaaa504a7c60cecec7affc9ae0e52
Budget-new-input: 100000000
Budget-output: 10000000
Budget-reserve: 1.5
Goal: enforcement
Time: 2026-11-29T18:48:24Z
Checks:
- npm test · pass
- npm run --silent test:judged · pass
- npm run --silent test:judged-records · pass
Evidence:
- The table of the audit rows, item 8: tools/ont-check/test/audit-selection.json, 105 rows, the ID set of issue 0022; its tests in tools/ont-check/test/tests-evidence.test.mjs, the table test and the fixture test, pass in npm test
- The judged run on the work commit: 5 judged tests passed, none skipped; its records Origin: judged in example/verify/runs of a separate clone of the branch, which JUDGE_RECORDS names, read by npm run --silent test:judged-records
