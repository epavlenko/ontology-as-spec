Seal: v1 1f8f246e0e10a1c4a8841e0c54202224f92e1f768e1fcb6cc79b060792a720d0
Record: done
Task: enforcement-tests-evidence
Commit: df62cef35eb3041ffe815dee10c09c95a5e341fa
Statement-hash: 8e28b72e2b43c9fb21d6d854a95b81a40b1c05a60af0b1d6df8f17ddf23ac950
Budget-new-input: 100000000
Budget-output: 10000000
Budget-reserve: 1.5
Goal: enforcement
Time: 2026-12-01T02:06:19Z
Checks:
- npm test · pass
- npm run --silent test:judged · pass
- npm run --silent test:judged-records · pass
Evidence:
- The table of the audit rows, item 8: tools/ont-check/test/audit-selection.json, 105 rows, the ID set of issue 0022; its tests in tools/ont-check/test/tests-evidence.test.mjs, the table test and the fixture test, pass in npm test
- The judged run on the work commit: 5 judged tests passed, none skipped; its records Origin: judged in example/verify/runs of a separate clone of the branch, which JUDGE_RECORDS names, read by npm run --silent test:judged-records
Fix-tests:
- tools/ont-check/test/tests-evidence.test.mjs · the decision in force states the evidence of a child of a failed parent as the ontology does · passed
- tools/ont-check/test/tests-evidence.test.mjs · the bound of the audit sweep admits at most FREE_CORES jobs at once and releases each · passed
- tools/ont-check/test/tests-evidence.test.mjs · the bound of the audit sweep hands a place over with no gap while a job waits · passed
