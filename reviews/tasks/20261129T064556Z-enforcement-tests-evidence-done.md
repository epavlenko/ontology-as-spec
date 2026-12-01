Seal: v1 33e5ab8dc6d955ce80cefb2b9db1c25a5f7b5725e8b2694b89bbddd53bbcdc14
Record: done
Task: enforcement-tests-evidence
Commit: cb3e775c2b602d978db1203e7a2d3ac50c71ddc1
Statement-hash: 89eb6e9508bad92ceefadf4da3177577144eaaa504a7c60cecec7affc9ae0e52
Budget-new-input: 100000000
Budget-output: 10000000
Budget-reserve: 1.5
Goal: enforcement
Time: 2026-11-29T06:45:56Z
Checks:
- npm test · pass
- npm run --silent test:judged · pass
- npm run --silent test:judged-records · pass
Evidence:
- The table of the audit rows, item 8: tools/ont-check/test/audit-selection.json, 105 rows, the ID set of issue 0022; its tests in tools/ont-check/test/tests-evidence.test.mjs, the table test and the fixture test, pass in npm test
- The judged run on the work commit: 5 judged tests passed, none skipped; its records Origin: judged in example/verify/runs of a separate clone of the branch, which JUDGE_RECORDS names, read by npm run --silent test:judged-records
