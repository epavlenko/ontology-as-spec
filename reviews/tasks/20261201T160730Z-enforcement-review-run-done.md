Seal: v1 cc356a9e003f8b47abb451a2f36447ec54a3ebb0cc0cf7771ae687256ad478d6
Record: done
Task: enforcement-review-run
Commit: 5d82af23598ae2d866b380cac251367ed2821d61
Statement-hash: 3877b3612c71af320843015a110a53ddabc48cc79589e0ad43c1aa042ca43362
Budget-new-input: 300000000
Budget-output: 30000000
Budget-reserve: 1.5
Time: 2026-12-01T16:07:30Z
Checks:
- npm test · pass
- node tools/ont-check/ont-check.mjs --config ont.config.json · pass
- node tools/ont-check/ont-check.mjs --config example/ont.config.json · pass
