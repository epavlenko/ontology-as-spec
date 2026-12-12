Seal: v1 f52912519ad30cb03e4f6ade0d69966611b70531a0cf7ddd0aac768be4b23615
Record: done
Task: adoption-gates-install
Commit: 65ad331134ab1603c4f518d202bf5996513f7991
Statement-hash: 072c4c4e592fdc0a9cd5b6ade8d2f5829925b6694b08345c8f9c67c2163a53f5
Goal: adoption-gates
Time: 2026-12-12T10:11:02Z
Checks:
- node tools/ont-check/ont-check.mjs --config ont.config.json · pass
- node tools/ont-check/guard-decisions.mjs --config ont.config.json · pass
- node --test tools/ont-check/test/adopt.test.mjs · pass
