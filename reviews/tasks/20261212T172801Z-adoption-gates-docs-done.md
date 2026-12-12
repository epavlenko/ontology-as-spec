Seal: v1 353641ab1a2242034c6f9fb4c748151c8aa297665a4c5463e653c22dd7faf2af
Record: done
Task: adoption-gates-docs
Commit: 971ce8cb1dc8667a92cf417cec2b5b8d3146ed1c
Statement-hash: f43f279176df0647964ca8ae59e377ccfa83e3b2fe0073a6c4f134f525c8d92d
Goal: adoption-gates
Time: 2026-12-12T17:28:01Z
Checks:
- node tools/ont-check/ont-check.mjs --config ont.config.json · pass
- node tools/ont-check/ont-check.mjs --config templates/ont.config.json · pass
- node tools/ont-check/guard-decisions.mjs --config ont.config.json · pass
- npm run --silent test:audit · pass
- node --test tools/ont-check/test/review-run.test.mjs tools/ont-check/test/adopt.test.mjs · pass
