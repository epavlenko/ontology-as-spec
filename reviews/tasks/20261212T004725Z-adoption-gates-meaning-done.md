Seal: v1 6b8a0123368aaabfc87105884868d62c7a92f1612c242ecbae6bbabdd313c8e4
Record: done
Task: adoption-gates-meaning
Commit: 8d7366c58af8a8141dee06d14eddc3f524d5a7b8
Statement-hash: 061d9adf77d0c515e07af566881dbda26095425a4d425835c2f3badfa70ef264
Goal: adoption-gates
Time: 2026-12-12T00:47:25Z
Checks:
- node tools/ont-check/ont-check.mjs --config ont.config.json --run · pass
- node tools/ont-check/guard-decisions.mjs --config ont.config.json · pass
- node --test tools/ont-check/test/oracle.test.mjs · pass
- npm run --silent test:audit · pass
