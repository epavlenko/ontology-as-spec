Seal: v1 01ed89ed6315c7b6214d2fd453319b457c1e6c3766b0fe557c3d15fcf6ab235f
Record: done
Task: adoption-gates-meaning
Commit: 9deff587338653144ed7b218de51decfe19e7e2b
Statement-hash: 061d9adf77d0c515e07af566881dbda26095425a4d425835c2f3badfa70ef264
Goal: adoption-gates
Time: 2026-12-12T05:47:01Z
Checks:
- node tools/ont-check/ont-check.mjs --config ont.config.json --run · pass
- node tools/ont-check/guard-decisions.mjs --config ont.config.json · pass
- node --test tools/ont-check/test/oracle.test.mjs · pass
- npm run --silent test:audit · pass
