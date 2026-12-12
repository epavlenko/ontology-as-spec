Seal: v1 a2e4f313e9c9ea1ef9d4bf02d720ac1a22ef0793b21782eb21ab5f03bbabe0d2
Record: done
Task: adoption-gates-hooks
Commit: a1e7fd09044248443ded4daaf65794d02cc887f7
Statement-hash: 34136dff68a6eb844248d9cf51486f92623c4f150777df46a3f351c03387fd95
Goal: adoption-gates
Time: 2026-12-12T13:31:57Z
Checks:
- node tools/ont-check/ont-check.mjs --config ont.config.json · pass
- node tools/ont-check/ont-check.mjs --config templates/ont.config.json · pass
- node tools/ont-check/guard-decisions.mjs --config ont.config.json · pass
- node --test tools/ont-check/test/adopt.test.mjs tools/ont-check/test/adoption.test.mjs · pass
