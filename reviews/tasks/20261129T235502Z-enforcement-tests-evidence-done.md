Seal: v1 90dd565987bff9627df9bcb03f54b67344e6e263bee062dac07859a1a7bc57bb
Record: done
Task: enforcement-tests-evidence
Commit: 35b9904492529eae3b51c596abca540f8b910936
Statement-hash: 8e28b72e2b43c9fb21d6d854a95b81a40b1c05a60af0b1d6df8f17ddf23ac950
Budget-new-input: 100000000
Budget-output: 10000000
Budget-reserve: 1.5
Goal: enforcement
Time: 2026-11-29T23:55:02Z
Checks:
- npm test · pass
- npm run --silent test:judged · pass
- npm run --silent test:judged-records · pass
Evidence:
- The table of the audit rows, item 8: tools/ont-check/test/audit-selection.json, 105 rows, the ID set of issue 0022; its tests in tools/ont-check/test/tests-evidence.test.mjs, the table test and the fixture test, pass in npm test
- The judged run on the work commit: 5 judged tests passed, none skipped; its records Origin: judged in example/verify/runs of a separate clone of the branch, which JUDGE_RECORDS names, read by npm run --silent test:judged-records
