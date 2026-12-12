Seal: v1 7000ec531d3c02fe588506598543678bc964a17867f7330a136d8943bf209037
Record: done
Task: adoption-gates-install
Commit: d7b3d880d3449cb75a8c0bc52522f5020c5aaf05
Statement-hash: b94d9983ea689f84dd5dea8a08d78521ca2382cb8dfcad3b4be03b430604fdba
Goal: adoption-gates
Time: 2026-12-12T11:58:01Z
Checks:
- node tools/ont-check/ont-check.mjs --config ont.config.json · pass
- node tools/ont-check/guard-decisions.mjs --config ont.config.json · pass
- node --test tools/ont-check/test/adopt.test.mjs · pass
