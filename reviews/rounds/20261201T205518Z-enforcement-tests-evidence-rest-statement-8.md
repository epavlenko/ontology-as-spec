Seal: v1 4a4bf08ec0c566f98671176fd2547d3c532b061ae52dbdbefff7af43dca97443
Task: enforcement-tests-evidence-rest
Step: statement-review
Narrow: false
Number: 8
Time: 2026-12-01T20:55:18Z
Commits: b53a403bbd5cb2b5b4c462c19ee290578e73e0cb
By: gpt-6.2-sol (OpenAI Codex)
Statement-hash: f9c2975f519c52403d6707f357698a6cad62d04633567c8f6c959834bf277d05
Gate-paths: ont.config.json, tools/ont-check/ont-check.mjs, tools/ont-check/lib.mjs, tools/ont-check/code-traces.mjs, tools/ont-check/judge.mjs, tools/ont-check/approach.json, tools/ont-check/test/tests-evidence.test.mjs, tools/ont-check/test/audit-selection.json, tools/ont-check/test/code-traces.test.mjs, tools/ont-check/test/ont-check.test.mjs
Brief-time: 2026-12-01T20:39:26Z
Tokens-new: 103280
Tokens-cached: 2676736
Tokens-out: 9609
Spend-record: 20261201T205518Z-enforcement-tests-evidence-rest-spend-snapshot.md
Round-checks: check.review-round.filed-right, check.review-round.whole-class
Findings:
- Ambiguous report proof cases · important · change · fixable
- Overlapping primary report acceptance · important · change · fixable

## Notes

- Ambiguous report proof cases: usual path, the step it breaks: verify item 1's report-gate proof in the 4b result review
- Overlapping primary report acceptance: usual path, the step it breaks: verify the usual-path edit of a fixture whose primary command is c
