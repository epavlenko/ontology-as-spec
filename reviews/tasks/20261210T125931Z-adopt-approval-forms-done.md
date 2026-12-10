Seal: v1 c478083ffbaf0d1da9763471f570f7932c9ded481e437f8b9c0bff1a30dffb4a
Record: done
Task: adopt-approval-forms
Commit: eebb6fd8c6dac8567422d359fdf02f4c845e6585
Statement-hash: e06becf744ce7a1b912d5fe8cfd8cbbb114ada8444a988b9ab68df596a1159f4
Time: 2026-12-10T12:59:31Z
Checks:
- node tools/ont-check/ont-check.mjs --config ont.config.json · pass
- node --test tools/ont-check/test/tasks.test.mjs tools/ont-check/test/oracle.test.mjs · pass
Evidence:
- measured: approval functions and task windows on 44 recorded tasks, 2299 comparisons, with no difference.
- measured: windows on 19345 recorded and synthetic cutoffs, with no difference.
- measured: all three tests of closed proof-language places passed.
