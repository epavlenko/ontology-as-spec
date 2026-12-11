Seal: v1 0f1eca7b0e30a3009c9b2c75bf27f61727e7ef90d0cf05565a32dc33ac74b133
Record: done
Task: source-register-meaning
Commit: 94cebb2ed5fdddc01ec7230e5924e6dbcdddcfb2
Statement-hash: 8aa35dbe2b50cb5a70d3121365d0f4410871e4b71a7e6e1224050ced2b026bef
Time: 2026-12-11T11:34:48Z
Checks:
- node tools/ont-check/ont-check.mjs --config ont.config.json --run · pass
- node tools/ont-check/guard-decisions.mjs --config ont.config.json · pass
- node --test tools/ont-check/test/oracle.test.mjs · pass
