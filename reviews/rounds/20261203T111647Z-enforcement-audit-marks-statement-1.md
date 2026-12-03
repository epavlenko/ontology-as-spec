Seal: v1 5925a958a592d2c3dbc132f49206c49be58661fa6ce4cca6e3406c558d4f71a3
Task: enforcement-audit-marks
Step: statement-review
Narrow: false
Number: 1
Time: 2026-12-03T11:16:47Z
Commits: f27197ce29bb1feab8b4355ef598117a6079d182
By: gpt-6.2-sol, Codex
Statement-hash: a5bef51b7357efdef31ed6276c29cf2b1f984207d7d8160e2d5f7f6d4d8123b7
Gate-paths: tools/ont-check/test/audit-selection.json, tools/ont-check/test/tests-evidence.test.mjs, tools/ont-check/test/audit-rows.audit.mjs
Brief-time: 2026-12-03T10:11:52Z
Tokens-new: 23727
Tokens-cached: 3813847
Tokens-out: 6055
Spend-record: 20261203T111647Z-enforcement-audit-marks-spend-snapshot.md
Findings:
- Fixture scope differs from the approved task row · important · change · fixable
- Required fix evidence falls outside the report · important · change · fixable
- Merge instructions use the superseded procedure · important · change · fixable
- Healthy narrowed run has contradictory expectations · important · change · fixable
- Required limitation holders are missing · important · change · fixable
- Journal update names the wrong decision · important · change · fixable

## Notes

- Fixture scope differs from the approved task row: usual path, the step it breaks: select the fixtures for replacement
- Required fix evidence falls outside the report: usual path, the step it breaks: record the class test and pass the required report check
- Merge instructions use the superseded procedure: usual path, the step it breaks: review and merge the task PR
- Healthy narrowed run has contradictory expectations: usual path, the step it breaks: add or edit a fixture whose narrowed report is healthy
- Required limitation holders are missing: usual path, the step it breaks: replace a rare-history fixture and validate its holder
- Journal update names the wrong decision: usual path, the step it breaks: record closure of the evaluator class
