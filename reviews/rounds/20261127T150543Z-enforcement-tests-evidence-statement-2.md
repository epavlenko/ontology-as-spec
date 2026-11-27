Seal: v1 cad939a3607e0804e39571146285a6095a846659ff894a94c853cde62329650b
Task: enforcement-tests-evidence
Step: statement-review
Narrow: false
Number: 2
Time: 2026-11-27T15:05:43Z
Commits: 3c17520fdf2ee1c24f56afdefc083266e7b1543b
By: gpt-6.2-sol, OpenAI Codex
Statement-hash: 48dc926a8cfaa836c691dc25d529b4d28391c2c63ce4ce0b00904d28a4680fc0
Gate-paths: .github/workflows/ont-check.yml, package.json, ont.config.json, example/ont.config.json, templates/ont.config.json, templates/README.md, templates/.github/workflows/ont-check.yml, tools/ont-check/approach.json, tools/ont-check/ont-check.mjs, tools/ont-check/lib.mjs, tools/ont-check/manual-runs.mjs, tools/ont-check/judge.mjs, tools/ont-check/gate-record.mjs, tools/ont-check/review.mjs, tools/ont-check/README.md, tools/ont-check/test/tests-evidence.test.mjs, tools/ont-check/test/audit-selection.json, tools/ont-check/test/ont-check.test.mjs, tools/ont-check/test/code-traces.test.mjs, tools/ont-check/test/tool-records.test.mjs, tools/ont-check/test/judge.test.mjs, tools/ont-check/test/manual-runs.test.mjs, tools/ont-check/test/review.test.mjs, tools/ont-check/test/merge-gate.test.mjs, tools/ont-check/test/options-documented.test.mjs
Brief-time: 2026-11-27T14:57:47Z
Tokens-new: 115141
Tokens-cached: 1023488
Tokens-out: 7493
Spend-record: 20261127T150543Z-enforcement-tests-evidence-spend-snapshot.md
Round-checks: check.review-round.filed-right, check.review-round.whole-class
Findings:
- Audit trigger coverage · important · change · fixable

## Notes

- Audit trigger coverage: usual path, the step it breaks: verify the audit fixture for an ordinary adapter edit before recording done
