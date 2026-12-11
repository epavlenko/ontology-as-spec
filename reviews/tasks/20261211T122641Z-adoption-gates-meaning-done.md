Seal: v1 b2510279cd94cf900373ba36c6152adbc9d9d600b44b473f28f9522209627677
Record: done
Task: adoption-gates-meaning
Commit: 74bc7fb3e66569e0b99daf8d165097c9e26f53e3
Statement-hash: 4c01060a00fee0b3a30007bb0b33d2e253393d16fde65b54e7efbf6460ed8531
Goal: adoption-gates
Time: 2026-12-11T12:26:41Z
Checks:
- node tools/ont-check/ont-check.mjs --config ont.config.json --run · pass
- node tools/ont-check/guard-decisions.mjs --config ont.config.json · pass
- node --test tools/ont-check/test/oracle.test.mjs · pass
- npm run --silent test:audit · pass
