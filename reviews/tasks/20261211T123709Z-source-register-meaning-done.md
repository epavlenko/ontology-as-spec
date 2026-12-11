Seal: v1 544a4dd9459a199c68f422814801598c8ab348103a7eeeb8921c038088167533
Record: done
Task: source-register-meaning
Commit: 036669ed55b2248876735eef2de146ea0650cdb5
Statement-hash: 8aa35dbe2b50cb5a70d3121365d0f4410871e4b71a7e6e1224050ced2b026bef
Time: 2026-12-11T12:37:09Z
Checks:
- node tools/ont-check/ont-check.mjs --config ont.config.json --run · pass
- node tools/ont-check/guard-decisions.mjs --config ont.config.json · pass
- node --test tools/ont-check/test/oracle.test.mjs · pass
