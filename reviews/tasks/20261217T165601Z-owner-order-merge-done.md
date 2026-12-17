Seal: v1 2abbd286e3383bfff32500c3cdb98cec92b24ab5f1b2465df94df8dd82f2d584
Record: done
Task: owner-order-merge
Commit: e44e1103be6d42ab605d2b26d8c26d67abf459e7
Statement-hash: a89a4ef8902bb5f404eb1fb4da7afa37e798677b09fd169282e8f6b1191e17e6
Time: 2026-12-17T16:56:01Z
Checks:
- node tools/ont-check/ont-check.mjs --config ont.config.json · pass
- node tools/ont-check/ont-check.mjs --config templates/ont.config.json · pass
- node tools/ont-check/guard-decisions.mjs --config ont.config.json · pass
- node --test tools/ont-check/test/tool-records.test.mjs tools/ont-check/test/merge-gate.test.mjs · pass
