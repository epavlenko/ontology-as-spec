Seal: v1 581542f4de2e02dbe67d8e2ab8174584a84e03fd348ef9beba972e2eda99e5f9
Record: done
Task: enforcement-review-run
Commit: 710209316437697b0db2ec5b946da3dc9450447b
Statement-hash: c2cf3b94b8434f3d1c918cb6bf5aecbfd7fbc3c076e21b1d041746be7b4b8993
Budget-new-input: 1000000000
Budget-output: 100000000
Budget-reserve: 1.5
Time: 2026-12-02T04:48:00Z
Checks:
- npm test · pass
- node tools/ont-check/ont-check.mjs --config ont.config.json · pass
- node tools/ont-check/ont-check.mjs --config example/ont.config.json · pass
