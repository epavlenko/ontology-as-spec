Seal: v1 3dd9d1b8f4bc2a5e5b5aab458e39e1d1266136938602abeb67153ee66029ced4
Record: done
Task: adoption-gates-meaning
Commit: a63af505e81b5595131fa93eae9e9111605451e5
Statement-hash: 061d9adf77d0c515e07af566881dbda26095425a4d425835c2f3badfa70ef264
Goal: adoption-gates
Time: 2026-12-12T04:30:19Z
Checks:
- node tools/ont-check/ont-check.mjs --config ont.config.json --run · pass
- node tools/ont-check/guard-decisions.mjs --config ont.config.json · pass
- node --test tools/ont-check/test/oracle.test.mjs · pass
- npm run --silent test:audit · pass
