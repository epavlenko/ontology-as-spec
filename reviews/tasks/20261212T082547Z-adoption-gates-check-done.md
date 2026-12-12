Seal: v1 61d0ca0693b61710d9a7bdd9e0167cb1aef1f8d342093441a2c5584a2b2428f3
Record: done
Task: adoption-gates-check
Commit: 79e899b88359ecc8a60ee7561b22e6ef363e1b0c
Statement-hash: 86ad88c67f04c3c3936c26720e7a61a97f19287dab8f28b73d47cb77aa47af69
Goal: adoption-gates
Time: 2026-12-12T08:25:47Z
Checks:
- node tools/ont-check/ont-check.mjs --config ont.config.json --run · pass
- node tools/ont-check/ont-check.mjs --config example/ont.config.json --run · pass
- node tools/ont-check/ont-check.mjs --config templates/ont.config.json · pass
- node tools/ont-check/guard-decisions.mjs --config ont.config.json · pass
- node --test tools/ont-check/test/merge-gate.test.mjs tools/ont-check/test/oracle.test.mjs · pass
- npm run --silent test:audit · pass
