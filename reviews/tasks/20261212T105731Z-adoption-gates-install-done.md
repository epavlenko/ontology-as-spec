Seal: v1 1f252eca270275b269aec0074f74f2a7d8c9bd9ccb15ade13d48bcc887caf75a
Record: done
Task: adoption-gates-install
Commit: bf9e9b2cba11ba9f6aa4bae1bf023307707a5ccc
Statement-hash: b94d9983ea689f84dd5dea8a08d78521ca2382cb8dfcad3b4be03b430604fdba
Goal: adoption-gates
Time: 2026-12-12T10:57:31Z
Checks:
- node tools/ont-check/ont-check.mjs --config ont.config.json · pass
- node tools/ont-check/guard-decisions.mjs --config ont.config.json · pass
- node --test tools/ont-check/test/adopt.test.mjs · pass
