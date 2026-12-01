Seal: v1 d29a285eefe87c3a3b30b8db87f7c8a3323b46a59e8f1f687d06325196cccedd
Record: done
Task: enforcement-review-run
Commit: 7edf772df31eeca35a4adcf78a5a730c8b90c80e
Statement-hash: 3877b3612c71af320843015a110a53ddabc48cc79589e0ad43c1aa042ca43362
Budget-new-input: 300000000
Budget-output: 30000000
Budget-reserve: 1.5
Time: 2026-12-01T20:24:53Z
Checks:
- npm test · pass
- node tools/ont-check/ont-check.mjs --config ont.config.json · pass
- node tools/ont-check/ont-check.mjs --config example/ont.config.json · pass
