Seal: v1 94f779c8a2c788bfa3c28aa8510e58d9e48c22d4afc97b416927a3bf7619381b
Record: done
Task: enforcement-tests-evidence
Commit: ca893c849cad4bce88fd998ba3a2db63684025b7
Statement-hash: 8e28b72e2b43c9fb21d6d854a95b81a40b1c05a60af0b1d6df8f17ddf23ac950
Budget-new-input: 100000000
Budget-output: 10000000
Budget-reserve: 1.5
Goal: enforcement
Time: 2026-11-30T19:56:04Z
Checks:
- npm test · pass
- npm run --silent test:judged · pass
- npm run --silent test:judged-records · pass
Evidence:
- The table of the audit rows, item 8: tools/ont-check/test/audit-selection.json, 105 rows, the ID set of issue 0022; its tests in tools/ont-check/test/tests-evidence.test.mjs, the table test and the fixture test, pass in npm test
- The judged run on the work commit: 5 judged tests passed, none skipped; its records Origin: judged in example/verify/runs of a separate clone of the branch, which JUDGE_RECORDS names, read by npm run --silent test:judged-records
Fix-tests:
- tools/ont-check/test/tests-evidence.test.mjs · the limitation of the audit sweep states what its bound holds and what runs outside it · passed
