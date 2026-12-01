Seal: v1 6a31812ca5884cbcb142ce885acf377f6e9f42447dee7f471f3e117ec2aced81
Record: done
Task: enforcement-tests-evidence
Commit: 1b51dc315ac9145e01cacd455c709ac57503f3d4
Statement-hash: 8e28b72e2b43c9fb21d6d854a95b81a40b1c05a60af0b1d6df8f17ddf23ac950
Budget-new-input: 100000000
Budget-output: 10000000
Budget-reserve: 1.5
Goal: enforcement
Time: 2026-11-30T11:11:14Z
Checks:
- npm test · pass
- npm run --silent test:judged · pass
- npm run --silent test:judged-records · pass
Evidence:
- The table of the audit rows, item 8: tools/ont-check/test/audit-selection.json, 105 rows, the ID set of issue 0022; its tests in tools/ont-check/test/tests-evidence.test.mjs, the table test and the fixture test, pass in npm test
- The judged run on the work commit: 5 judged tests passed, none skipped; its records Origin: judged in example/verify/runs of a separate clone of the branch, which JUDGE_RECORDS names, read by npm run --silent test:judged-records
