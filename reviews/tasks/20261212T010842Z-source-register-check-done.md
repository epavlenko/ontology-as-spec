Seal: v1 f3f10f127f4f838926a838c5562674b906f9946f680ca1487efcdb082ed39b46
Record: done
Task: source-register-check
Commit: 9049729dac650e6ba80e0fed3b4d5aab78126cbe
Statement-hash: 9aae6c1a568c320a0721ccd736e983a925e7e2f144e9a9e75f6f4c05e5799af2
Goal: source-register
Time: 2026-12-12T01:08:42Z
Checks:
- node tools/ont-check/ont-check.mjs --config ont.config.json --run · pass
- node tools/ont-check/guard-decisions.mjs --config ont.config.json · pass
- node --test tools/ont-check/test/source-register.test.mjs tools/ont-check/test/oracle.test.mjs · pass
