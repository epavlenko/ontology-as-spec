Seal: v1 da29ad193632dd30441e32926241f43a690edc76d1db4c8f6f9b0abe8b9accc9
Record: done
Task: adoption-gates-hooks
Commit: 96efb7ee0c5f2f8af1934a77dcfde51856ed5d09
Statement-hash: 34136dff68a6eb844248d9cf51486f92623c4f150777df46a3f351c03387fd95
Goal: adoption-gates
Time: 2026-12-12T14:14:25Z
Checks:
- node tools/ont-check/ont-check.mjs --config ont.config.json · pass
- node tools/ont-check/ont-check.mjs --config templates/ont.config.json · pass
- node tools/ont-check/guard-decisions.mjs --config ont.config.json · pass
- node --test tools/ont-check/test/adopt.test.mjs tools/ont-check/test/adoption.test.mjs · pass
