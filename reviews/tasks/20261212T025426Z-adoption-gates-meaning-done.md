Seal: v1 2b3a2ad4bd5415b7f5fe3f7089b2c6dedbffc625a9ca25f57dbe2b12bc62b2bd
Record: done
Task: adoption-gates-meaning
Commit: 855934ffa64d9009cadcb645779520218162fd3f
Statement-hash: 061d9adf77d0c515e07af566881dbda26095425a4d425835c2f3badfa70ef264
Goal: adoption-gates
Time: 2026-12-12T02:54:26Z
Checks:
- node tools/ont-check/ont-check.mjs --config ont.config.json --run · pass
- node tools/ont-check/guard-decisions.mjs --config ont.config.json · pass
- node --test tools/ont-check/test/oracle.test.mjs · pass
- npm run --silent test:audit · pass
