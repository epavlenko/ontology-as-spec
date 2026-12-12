Seal: v1 c8d771537752b383b395fcaa0cae27dc26915b861a73f618973fde4c766867bd
Record: done
Task: adoption-gates-docs
Commit: 830d93b3bbf5887497689969db97e1b7d7d4aac5
Statement-hash: f43f279176df0647964ca8ae59e377ccfa83e3b2fe0073a6c4f134f525c8d92d
Goal: adoption-gates
Time: 2026-12-12T16:11:27Z
Checks:
- node tools/ont-check/ont-check.mjs --config ont.config.json · pass
- node tools/ont-check/ont-check.mjs --config templates/ont.config.json · pass
- node tools/ont-check/guard-decisions.mjs --config ont.config.json · pass
- npm run --silent test:audit · pass
- node --test tools/ont-check/test/review-run.test.mjs tools/ont-check/test/adopt.test.mjs · pass
