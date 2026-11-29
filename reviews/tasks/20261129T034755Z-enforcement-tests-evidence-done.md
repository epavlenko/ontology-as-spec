Seal: v1 59fe0c38988929ef123d97888e3b8674fe53d40402354d66022f3a5b3d4dec2e
Record: done
Task: enforcement-tests-evidence
Commit: 01cd0d54d61704a5ab895dbe56ba1cec3fba2697
Statement-hash: 89eb6e9508bad92ceefadf4da3177577144eaaa504a7c60cecec7affc9ae0e52
Budget-new-input: 100000000
Budget-output: 10000000
Budget-reserve: 1.5
Goal: enforcement
Time: 2026-11-29T03:47:55Z
Checks:
- npm test · pass
- npm run --silent test:judged · pass
- npm run --silent test:judged-records · pass
Evidence:
- The table of the audit rows, item 8: tools/ont-check/test/audit-selection.json, 105 rows, the ID set of issue 0022; its tests in tools/ont-check/test/tests-evidence.test.mjs, the table test and the fixture test, pass in npm test
- The judged run on the work commit: 5 judged tests passed, none skipped; its records Origin: judged in example/verify/runs of a separate clone of the branch, which JUDGE_RECORDS names, read by npm run --silent test:judged-records
